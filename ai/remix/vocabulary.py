"""Từ khóa tiếng Việt, Anh, Nhật để hiểu câu khách nói. Đuôi `|` ngăn các cách nói cùng nghĩa."""

KIND_WORDS = {
    "t-shirt": "áo thun|áo phông|tee|áo thun cổ tròn|t-shirt|tshirt|t shirt|Tシャツ|ティーシャツ|カットソー",
    "polo": "áo polo|polo|áo thun có cổ|ポロシャツ|ポロ",
    "shirt": "áo sơ mi|sơ mi|áo kiểu|button-up shirt|button down|dress shirt|blouse|shirt|シャツ|ブラウス|ワイシャツ",
    "sweater": "áo len|sweater|áo nỉ|cardigan|jumper|sweatshirt|pullover|セーター|ニット|スウェット|トレーナー|カーディガン",
    "hoodie": "hoodie|áo hoodie|áo nỉ có mũ|hooded sweatshirt|zip hoodie|パーカー|フーディー|フード付きスウェット",
    "jacket": "áo khoác|jacket|bomber|áo gió|khoác|coat|windbreaker|bomber jacket|ジャケット|アウター|ブルゾン|コート|上着",
    "blazer": "blazer|áo vest|áo blazer|suit jacket|ブレザー|テーラードジャケット",
    "dress": "đầm|váy liền|váy|cái đầm|đầm suông|dress|gown|sundress|ワンピース|ドレス|ワンピ",
    "skirt": "chân váy|cái chân váy|váy ngắn rời|skirt|mini skirt|pleated skirt|スカート|ミニスカート|ロングスカート",
    "pants": "quần dài|quần tây|quần|quần vải|quần thun dài|pants|trousers|sweatpants|slacks|joggers|パンツ|ズボン|スラックス|長ズボン",
    "jeans": "quần jean|quần jeans|quần bò|jeans|denim pants|ジーンズ|ジーパン|デニムパンツ",
    "shorts": "quần short|quần đùi|quần ngắn|quần sọt|shorts|short pants|bermudas|ショートパンツ|ハーフパンツ|短パン|ショーツ",
    "shoes": "giày|đôi giày|sneaker|giày thể thao|shoes|sneakers|trainers|loafers|靴|スニーカー|シューズ",
    "bag": "túi|túi xách|balo|túi đeo chéo|bag|handbag|backpack|tote|バッグ|かばん|リュック|トートバッグ",
    "hat": "nón kết|mũ lưỡi trai|nón len|nón bucket|cap|baseball cap|beanie|bucket hat|帽子|キャップ|ニット帽",
}

COLOR_WORDS = {
    "black": "đen|black",
    "white": "trắng|white|off-white",
    "grey": "xám|grey|gray|ghi|silver|bạc",
    "red": "đỏ|red|burgundy|wine|đỏ đô",
    "pink": "hồng|pink|rose",
    "brown": "nâu|brown|mocha|chocolate",
    "beige": "be|beige|kem|cream|khaki|ivory",
    "yellow": "vàng|yellow|gold",
    "orange": "cam|orange",
    "green": "xanh lá|xanh rêu|rêu|green|olive|xanh ngọc|mint|moss",
    "blue": "xanh dương|xanh navy|navy|blue|xanh nhạt|xanh biển|xanh wash|dương|light blue",
    "purple": "tím|purple|lavender",
}
# Tiếng Nhật viết liền, không tách từ như trên được.
COLOR_WORDS_JA = {
    "black": "黒|ブラック",
    "white": "白|ホワイト",
    "red": "赤|レッド",
    "pink": "ピンク",
    "grey": "グレー|灰",
    "brown": "茶|ブラウン",
    "beige": "ベージュ",
    "blue": "青|ブルー|ネイビー",
    "green": "緑|グリーン",
    "yellow": "黄",
    "purple": "紫",
}

# Sắc độ cụ thể hơn màu gốc.
SHADES = {
    "burgundy": r"burgundy|maroon|wine|đỏ đô|đỏ rượu|đỏ mận|ワインレッド|ボルドー|バーガンディ",
    "navy": r"\bnavy\b|xanh navy|xanh đen|xanh than|ネイビー|紺",
    "olive": r"olive|khaki green|army green|xanh rêu|xanh ô liu|xanh lính|オリーブ|カーキ",
    "light blue": r"light blue|sky blue|baby blue|xanh nhạt|xanh da trời|xanh biển nhạt|水色|ライトブルー|スカイブルー",
    "mint": r"\bmint\b|xanh bạc hà|ミント",
}

# Chữ mà question.py đã hiểu, hoặc không mang ý nghĩa gì về món đồ. Còn chữ nào ngoài đây
# ("hình con mèo", "ruffles") thì ranker.py so thêm cả câu với ảnh của từng món.
UNDERSTOOD_VI = (
    "không hình in|không họa tiết|không hoạ tiết|trơn|tay dài|tay ngắn|dài tay|ngắn tay|sát nách|tay|dài|ngắn"
    "|màu sắc|màu|xanh|da trời|nhạt|đậm|sẫm|tối|sáng|hơn|chút|một|tí|vẫn|giữ|nhưng|mà|và|cái|chiếc|này|đó|kiểu|loại"
    "|giống|như|thế|vậy|cho|mình|tôi|em|muốn|tìm|đổi|sang|thành|có|là|bản|nha|nhé|ạ|với|áo|nón|mũ|món|đồ|thôi"
)
UNDERSTOOD_EN = (
    "no print|without print|plain|solid|long|short|sleeves?|sleeved|sleeveless|longer|shorter|light|lighter|dark|darker"
    "|pale|bright|brighter|colou?rs?|in|this|that|these|it|the|a|an|but|and|with|of|is|are|be|has|have|to|more|less|bit"
    "|little|same|like|one|please|want|i|make|just|version|style|still|keep|hat|top|item|piece|thing"
)
UNDERSTOOD_JA = (
    "無地|柄なし|長袖|半袖|ノースリーブ|長い|短い|長め|短め|もっと|少し|明るい|暗い|薄い|濃い|色|この|これ|みたいな|同じ"
    "|にして|して|ください|欲しい|で|の|を|が|に|は|と|も|い"
)
