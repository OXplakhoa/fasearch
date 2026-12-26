# Remix: tìm bằng ảnh kèm câu nói

Khách gửi một ảnh và nói muốn đổi gì, ví dụ "áo này màu đen". Remix giữ những gì khách không nhắc tới (loại món, kiểu dáng, chất liệu) và chỉ đổi điều khách nói. Câu nói có thể bằng tiếng Việt, Anh hoặc Nhật.

## Cách hoạt động

| Bước | File | Việc |
|---|---|---|
| 1. Đọc ảnh | `photo.py` | Tách món đồ khỏi nền (SegFormer), tính vector (FashionSigLIP và một bản đã dạy thêm), đoán loại, màu, kiểu dáng |
| 2. Hiểu câu | `question.py`, `vocabulary.py` | Model ngôn ngữ nhỏ (multilingual-e5-small đã dạy thêm) đoán điều muốn đổi, vài luật chữ sửa chỗ mơ hồ |
| 3. So với shop | `features.py` | Mỗi món cùng nhóm thành một hàng số: giống ảnh bao nhiêu, có đúng điều khách nói không |
| 3b. Đọc cả câu | `sentence.py` | Chỉ khi câu có chữ ngoài danh sách ("hình trái tim"): phần đọc chữ của FashionSigLIP so cả câu tiếng Anh với ảnh từng món |
| 4. Xếp hạng | `ranker.py`, `ranker.npz` | Cây quyết định đã học chấm điểm, chia "đúng ý" và "gần giống" |

Model xếp hạng học từ 16.207 cặp (ảnh kèm câu, món đồ) do Qwen3-VL-30B chấm trên Colab. Lúc chạy không cần GPU hay model lớn.

## Kết quả

Tỷ lệ món đúng trong 5 món đầu, mỗi bộ 30 câu chưa từng dùng để dạy. Đúng nghĩa là đúng loại món, đúng điều khách muốn đổi và giữ được phần còn lại. Claude chấm bằng mắt.

| Kho hàng | CLIP (nửa ảnh, nửa chữ) | Remix |
|---|---|---|
| Shop, 2.548 món | 18% | 68% |
| H&M (Kaggle), 17.010 món | 35% | 81% |

Bộ của shop đã được dùng để chọn ngưỡng "đúng ý", nên 68% hơi lạc quan. Với 30 câu, 81% có khoảng tin cậy 95% từ 71% đến 90%.

Thêm 30 câu khó ("tối màu hơn", "có hình trái tim", "with ruffles"), cùng cách chấm. SPRC là model nghiên cứu điểm cao ở FashionIQ, nhận câu tiếng Anh viết tay:

| Kho hàng | Trước khi có `sentence.py` và so độ sáng | SPRC | Remix |
|---|---|---|---|
| Shop | 17% | 37% | 42% |
| H&M | 23% | 56% | 56% |

Cách "chỉ đọc cả câu khi cần" được chọn sau khi xem bộ câu khó này, nên số của Remix hơi lạc quan. Bản chốt trước khi xem được 33% và 49%. Ở 60 câu thường ngày, thứ tự không đổi (65% và 80%, SPRC 43% và 60%).

Câu có chữ ngoài danh sách thì mọi kết quả nằm ở "gần giống", không có "đúng ý".

Còn yếu: câu tiếng Việt về chi tiết hay bị dịch sai ("rằn ri", "túi trước ngực"); đổi màu chữ in; khi chỉ đổi màu sọc, kết quả đôi khi mất sọc hoặc khác tay áo; áo măng tô có thể bị đọc thành đầm.

## Chạy

```bash
pip install -r remix/requirements.txt
REMIX_DATA_DIR=/đường/dẫn/remix-data remix/start.sh
```

Sau đó đặt `REMIX_URL=http://127.0.0.1:8791` cho AI service. Để trống `REMIX_URL`, hoặc khi Remix lỗi hay quá giờ, `/api/search/multimodal` tự dùng CLIP.

Dịch vụ chạy trên CPU, tối đa 2 nhân và 3 GB. Ảnh mới mất 4–5 giây; hỏi lại cùng ảnh thì nhanh hơn vì 8 ảnh gần nhất được giữ trong bộ nhớ, không ghi ra đĩa.

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `REMIX_DATA_DIR` | bắt buộc | Thư mục model và dữ liệu shop |
| `REMIX_PORT` | `8791` | Cổng, chỉ mở trên `127.0.0.1` |
| `REMIX_THREADS` | `2` | Số luồng tính toán |
| `REMIX_PYTHON` | `python3` | Python dùng trong `start.sh` |

Các file trong `REMIX_DATA_DIR` nặng khoảng 500 MB nên không nằm trong repo:

| File | Nội dung |
|---|---|
| `photo-encoder.pt` | FashionSigLIP đã dạy thêm |
| `language.pt` | Model hiểu câu nói |
| `photo-heads.npz`, `color-head.npz` | Phần đoán loại, kiểu dáng, màu |
| `shop-items.npz` | Vector và nhãn của từng món trong shop |

`shop-items.npz` tính sẵn cho kho hàng hiện tại, nên hàng mới chưa xuất hiện trong kết quả Remix cho tới khi file này được tính lại.

## API

`POST /remix?q=<câu nói>&en=<câu tiếng Anh, tùy chọn>&kind=<loại món, tùy chọn>`, thân là file ảnh, tối đa 10 MB và 50 triệu điểm ảnh.

```json
{"kind": "t-shirt", "kinds": ["t-shirt", "sweater"], "exact": ["807", "806"], "near": ["900"]}
```

`400`: thiếu câu, loại món lạ hoặc ảnh không đọc được. `503`: đang bận quá 15 giây. `GET /health` trả số món đã nạp.

## Test

```bash
python -m pytest test/unit/test_remix_engine.py
```
