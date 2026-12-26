import os
import math
import uuid
import shutil
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.concurrency import run_in_threadpool
from src.schemas.common import ApiResponse
from src.schemas.search import SearchTextRequest, SearchData
from src.services.remix_client import search_remix, validate_photo_kind
from src.services.search_service import SearchService
from src.services.query_translation import translate_query
from src.core.config import settings, BASE_DIR
from src.core.exceptions import InvalidInputError

router = APIRouter()

# Cấu hình từ configs/database.yaml và .env
MAX_SEARCH_LIMIT = settings.app.max_search_limit
VALID_IMAGE_EXTENSIONS = ('.png', '.jpg', '.jpeg', '.webp')

# Tự động trỏ tới thư mục uploads theo cấu hình
UPLOAD_DIR = os.path.join(BASE_DIR, settings.app.upload_dir)
os.makedirs(UPLOAD_DIR, exist_ok=True)


@router.post("/search/text", response_model=ApiResponse[SearchData])
async def api_search_text(request: SearchTextRequest):
    if request.limit < 1 or request.limit > MAX_SEARCH_LIMIT:
        raise HTTPException(
            status_code=400,
            detail=f"Tham số limit phải nằm trong khoảng từ 1 đến {MAX_SEARCH_LIMIT}"
        )

    query = request.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Chuỗi tìm kiếm (query) không được để trống")

    try:
        search_srv = SearchService()
        results = search_srv.search_by_text(query, request.limit)
    except InvalidInputError as e:
        raise HTTPException(status_code=400, detail=str(e))
    # Field dịch non-breaking: lỗi dịch không được làm hỏng search (fallback).
    try:
        translation = translate_query(query)
    except Exception:
        translation = None
    return {
        "success": True,
        "status_code": 200,
        "message": "Tìm kiếm theo văn bản thành công",
        "data": {
            "total": len(results),
            "results": results,
            "translated_query": translation.translated_query if translation else query,
            "query_language": translation.query_language if translation else "en",
        },
        "errors": None
    }


@router.post("/search/image", response_model=ApiResponse[SearchData])
async def api_search_image(file: UploadFile = File(...), limit: int = Form(5)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Không tìm thấy file đính kèm")

    # 1. Kiểm tra định dạng file ảnh (File extension validation)
    file_ext = os.path.splitext(file.filename)[1].lower()
    if file_ext not in VALID_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Định dạng file '{file_ext}' không hợp lệ. Chỉ chấp nhận các file: {', '.join(VALID_IMAGE_EXTENSIONS)}"
        )

    # 2. Ràng buộc tham số limit theo cấu hình configs/database.yaml
    if limit < 1 or limit > MAX_SEARCH_LIMIT:
        raise HTTPException(
            status_code=400,
            detail=f"Tham số limit phải nằm trong khoảng từ 1 đến {MAX_SEARCH_LIMIT}"
        )

    # 3. Tạo tên file tạm ngẫu nhiên bằng UUID để chống Race Condition khi nhiều client upload cùng lúc
    # Chỉ dùng phần mở rộng đã kiểm tra: tên file do client gửi (có thể chứa ../ hoặc ký tự lạ) không đi vào đường dẫn
    unique_filename = f"{uuid.uuid4()}{file_ext}"
    file_location = os.path.join(UPLOAD_DIR, unique_filename)

    try:
        with open(file_location, "wb+") as file_object:
            shutil.copyfileobj(file.file, file_object)

        try:
            search_srv = SearchService()
            results = search_srv.search_by_image(file_location, limit)
        except InvalidInputError as e:
            raise HTTPException(status_code=400, detail=str(e))
        return {
            "success": True,
            "status_code": 200,
            "message": "Tìm kiếm theo hình ảnh thành công",
            "data": {
                "total": len(results),
                "results": results
            },
            "errors": None
        }
    finally:
        # 4. Đảm bảo file tạm luôn được dọn dẹp kể cả khi có ngoại lệ xảy ra
        if os.path.exists(file_location):
            os.remove(file_location)


@router.post("/search/multimodal", response_model=ApiResponse[SearchData])
async def api_search_multimodal(
    file: UploadFile = File(...),
    query: str = Form(...),
    limit: int = Form(5),
    text_weight: float = Form(0.5),
    photo_kind: str = Form(""),
):
    """
    Endpoint tìm kiếm đa phương thức kết hợp cả Hình ảnh và Văn bản mô tả.
    - file: Ảnh thời trang mẫu làm gốc
    - query: Chuỗi mô tả bổ trợ hoặc điều chỉnh phong cách (vd: 'màu xanh', 'phong cách vintage')
    - limit: Số lượng kết quả tối đa trả về
    - text_weight: Trọng số ưu tiên văn bản (0.0: 100% theo ảnh, 1.0: 100% theo chữ, 0.5: cân bằng), chỉ dùng cho CLIP
    - photo_kind: Loại món trong ảnh do khách chọn (vd: 'shirt'); bỏ trống thì Remix tự đoán

    Remix trả lời khi được bật (REMIX_URL); nếu không thì CLIP.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Không tìm thấy file đính kèm")

    if not query or not query.strip():
        raise HTTPException(status_code=400, detail="Chuỗi tìm kiếm (query) không được để trống")

    # 1. Kiểm tra định dạng file ảnh
    file_ext = os.path.splitext(file.filename)[1].lower()
    if file_ext not in VALID_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Định dạng file '{file_ext}' không hợp lệ. Chỉ chấp nhận các file: {', '.join(VALID_IMAGE_EXTENSIONS)}"
        )

    # 2. Ràng buộc tham số limit
    if limit < 1 or limit > MAX_SEARCH_LIMIT:
        raise HTTPException(
            status_code=400,
            detail=f"Tham số limit phải nằm trong khoảng từ 1 đến {MAX_SEARCH_LIMIT}"
        )

    # 3. Ràng buộc tham số text_weight
    if math.isnan(text_weight) or text_weight < 0.0 or text_weight > 1.0:
        raise HTTPException(
            status_code=400,
            detail="Tham số text_weight phải nằm trong khoảng từ 0.0 đến 1.0"
        )

    # 4. Remix hiểu câu muốn đổi gì; không trả lời được thì đi tiếp với CLIP bên dưới
    try:
        kind = validate_photo_kind(photo_kind)
    except InvalidInputError as e:
        raise HTTPException(status_code=400, detail=str(e))
    photo = await file.read()
    await file.seek(0)
    remix = await run_in_threadpool(search_remix, photo, query.strip(), limit, kind)
    if remix:
        return {
            "success": True,
            "status_code": 200,
            "message": "Tìm kiếm đa phương thức kết hợp thành công",
            "data": {"total": len(remix["results"]), **remix},
            "errors": None,
        }

    # 5. Tạo tên file tạm ngẫu nhiên bằng UUID để chống Race Condition
    # Chỉ dùng phần mở rộng đã kiểm tra: tên file do client gửi (có thể chứa ../ hoặc ký tự lạ) không đi vào đường dẫn
    unique_filename = f"{uuid.uuid4()}{file_ext}"
    file_location = os.path.join(UPLOAD_DIR, unique_filename)

    try:
        with open(file_location, "wb+") as file_object:
            shutil.copyfileobj(file.file, file_object)

        try:
            search_srv = SearchService()
            results = search_srv.search_multimodal(
                image_path=file_location,
                query_text=query.strip(),
                limit=limit,
                text_weight=text_weight,
            )
        except InvalidInputError as e:
            raise HTTPException(status_code=400, detail=str(e))
        try:
            translation = translate_query(query.strip())
        except Exception:
            translation = None
        return {
            "success": True,
            "status_code": 200,
            "message": "Tìm kiếm đa phương thức kết hợp thành công",
            "data": {
                "total": len(results),
                "results": results,
                "translated_query": translation.translated_query if translation else query.strip(),
                "query_language": translation.query_language if translation else "en",
            },
            "errors": None
        }
    finally:
        # 6. Đảm bảo file tạm luôn được dọn dẹp an toàn
        if os.path.exists(file_location):
            os.remove(file_location)

