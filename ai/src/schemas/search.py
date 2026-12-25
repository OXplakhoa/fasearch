from typing import List, Optional, Dict, Any
from pydantic import BaseModel

from src.db.enums import MatchGroup


class SearchResultItem(BaseModel):
    """Cấu trúc một kết quả tìm kiếm sản phẩm thời trang trả về cho Client."""
    id: str
    score: float
    image_path: str
    file_name: str
    catalog: Optional[str] = None
    product_id: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    # Chỉ có khi Remix trả lời: đúng ý hay gần giống
    match: Optional[MatchGroup] = None


class SearchData(BaseModel):
    """Cấu trúc data cho kết quả tìm kiếm thời trang."""
    total: int
    results: List[SearchResultItem]
    # Non-breaking: query gốc + bản dịch Anh dùng để encode CLIP.
    # BE cũ bỏ qua field thừa trong JSON nên hợp đồng hiện tại giữ nguyên.
    translated_query: Optional[str] = None
    query_language: Optional[str] = None
    # Loại món Remix nhận ra trong ảnh, kèm các khả năng khác để khách sửa
    photo_kind: Optional[str] = None
    photo_kinds: Optional[List[str]] = None


class SearchTextRequest(BaseModel):
    """Dữ liệu Client gửi lên khi tìm kiếm bằng từ khóa văn bản."""
    query: str
    limit: int = 5
