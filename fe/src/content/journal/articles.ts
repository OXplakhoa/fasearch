import type { Language } from "../../i18n/config.ts";

export type LocalizedText = Record<Language, string>;

export type JournalCategorySlug =
  | "hom-nay-mac-gi"
  | "phoi-do"
  | "phong-cach-song"
  | "xu-huong-bo-suu-tap";

export type JournalOutfitBlock = {
  title: LocalizedText;
  productIds: number[];
  stylingNote: LocalizedText;
  afterSectionIndex: number;
};

export type JournalArticle = {
  slug: string;
  category: JournalCategorySlug;
  categoryName: LocalizedText;
  title: LocalizedText;
  dek: LocalizedText;
  readingMinutes: number;
  publishedAt: string;
  collectionSlug: string | null;
  coverImage: string;
  coverAlt: LocalizedText;
  body: LocalizedText;
  outfitBlocks: JournalOutfitBlock[];
};

export const JOURNAL_ARTICLES: readonly JournalArticle[] = [
  {
    slug: "rotation-3-doi-sneaker-cho-tu-do-hang-ngay",
    category: "hom-nay-mac-gi",
    categoryName: {
      vi: "Hôm nay mặc gì",
      en: "What to Wear Today",
      ja: "今日のコーデ",
    },
    title: {
      vi: "Rotation 3 đôi sneaker cho tủ đồ hằng ngày: văn phòng, ngày mưa và cuối tuần",
      en: "The 3-Pair Sneaker Rotation: Workdays, Rainy Commutes, and Weekend Miles",
      ja: "毎日を回すスニーカー3足ローテーション：オフィス、雨の日、週末の着こなし",
    },
    dek: {
      vi: "Thay vì tích trữ hàng chục đôi giày theo trào lưu, công thức xoay vòng ba dáng giày cốt lõi giúp bạn mặc đẹp mọi dịp và kéo dài tuổi thọ đệm giày.",
      en: "Instead of chasing endless sneaker drops, rotating three purposeful silhouettes covers every weekday dress code while letting cushioning recover between wears.",
      ja: "流行に合わせて何十足も増やすのではなく、役割の異なる3つのシルエットをローテーションすることで、毎日の装いを整えながらクッション性も長持ちさせます。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-25",
    collectionSlug: null,
    coverImage: "/journal/rotation-3-doi-sneaker-cho-tu-do-hang-ngay.jpg",
    coverAlt: {
      vi: "Hai bạn trẻ Việt Nam ngồi trên bậc thềm đá sáng nắng cùng ba dáng sneaker gồm giày da trắng, giày chạy bộ retro xám chàm và giày vải xanh rêu",
      en: "Two young Vietnamese models seated on sunlit travertine terrace steps showcasing white leather court sneakers, grey-indigo retro runners, and olive canvas low-tops",
      ja: "陽の当たる石段に座り、白のレザースニーカー、グレー×インディゴのレトロランナー、オリーブのキャンバスローカットを見せる2人のモデル",
    },
    body: {
      vi: "Nhiều người có thói quen mua thêm giày chỉ vì một phối màu đang nổi trên mạng, nhưng sáng đi làm vẫn quanh quẩn đúng một đôi cũ vì những đôi còn lại quá khó phối. Các chuyên trang như Highsnobiety hay cộng đồng thời trang nam quốc tế đều gặp nhau ở một điểm: một tủ giày thực dụng không cần số lượng lớn, chỉ cần phân vai rõ ràng để mỗi đôi xử lý trọn vẹn một nhóm trang phục và điều kiện di chuyển.\n\n## Vì sao 3 đôi tốt hơn 10 đôi đi theo trend\n\nĐi cùng một đôi giày liên tục mỗi ngày khiến lớp đệm xốp không có thời gian đàn hồi lại, đồng thời hơi ẩm từ mồ hôi và đường phố Việt Nam dễ tích tụ trong lót giày. Khi xoay vòng ba đôi cách ngày, mỗi đôi có ít nhất 24 giờ thoáng khí hoàn toàn. Quan trọng hơn, ba phom giày khác nhau—da tối giản, retro runner và canvas nhẹ—tự động bao phủ từ phòng họp sáng đến những buổi tối đi bộ vài cây số ở phố đi bộ hay khu chợ cuối tuần.\n\n## Đôi 1: sneaker da tối giản cho văn phòng và gặp đối tác\n\nĐây là đôi giày làm cầu nối giữa đồ công sở và đồ thường ngày. Phom thấp cổ gọn gàng bằng da trơn màu trắng hoặc kem ngà giúp quần kaki ống đứng hay quần âu trông nhẹ nhàng hơn mà vẫn giữ được vẻ chỉn chu khi bước vào phòng họp. Chỉ cần tránh các chi tiết logo quá lớn hoặc đế quá hầm hố; một đôi court sneaker sạch sẽ đi cùng áo polo sáng màu và túi tote da đã đủ gọn mắt từ bãi xe lên thang máy.\n\n## Đôi 2: giày chạy retro êm chân cho ngày đi bộ nhiều\n\nNhững ngày lịch làm việc trải dài từ sáng tới tối hoặc phải đi lại liên tục giữa nhiều điểm hẹn, một đôi giày vải mỏng đế bẹt sẽ nhanh chóng làm mỏi gót chân. Đó là lúc dòng retro runner với đế đệm dày và thân phối lưới da lộn phát huy tác dụng. Ngoài sự êm ái, độ phồng nhẹ của thân giày chạy cổ điển đặc biệt cân đối với quần ống suông hoặc quần kaki rộng đang thịnh hành, giúp gấu quần rơi tự nhiên mà không bị quét đất.\n\n## Đôi 3: giày vải canvas hoặc slip-on cho cuối tuần và trời ẩm\n\nỞ thành phố hay có những cơn mưa rào bất chợt vào chiều tối, mang một đôi da lộn đắt tiền ra đường chẳng khác nào tự làm khó mình. Một đôi giày vải canvas thấp cổ màu trung tính hoặc rêu trầm vừa nhẹ chân, vừa dễ xỏ nhanh khi chạy việc vặt cuối tuần, lại khô thoáng nhanh hơn hẳn nếu lỡ gặp vũng nước. Đây cũng là đôi giày càng đi càng có nét bụi bặm tự nhiên khi phối cùng áo thun boxy và quần jeans ống đứng.\n\n## Gợi ý xoay vòng cho nữ: giữ độ nhẹ và thanh thoát\n\nVới tủ đồ nữ, nguyên tắc ba đôi vẫn giữ nguyên tinh thần nhưng chuyển sang những phom gọn cổ chân hơn để hợp cả váy dài lẫn quần suông. Một đôi sneaker da cổ thấp màu be sáng mặc đẹp với sơ mi và chân váy midi đi làm; một đôi Mary Jane vải canvas mũi tròn thêm nét mềm mại cho ngày dạo phố; và một đôi giày vải tối giản để sẵn cho những buổi chạy việc nhanh.\n\n## Ba thói quen giữ giày bền phom trong khí hậu ẩm\n\nThứ nhất, không cất giày ngay vào tủ kín sau khi đi ngoài nắng hoặc mưa về; hãy tháo dây lỏng nhẹ và đặt ở góc thoáng gió qua đêm. Thứ hai, nhét cốt giày gỗ hoặc giấy không mực giữ mũi giày khỏi gãy nếp nhăn sâu. Cuối cùng, lau sạch bùn đất bám ở mép đế cao su bằng khăn ẩm ngay trong ngày để vết bẩn không ăn ố lâu dài.\n\n## Nguồn tham khảo\n\n- [Highsnobiety — The 5 Sneaker Styles Every Man Needs In His Rotation](https://www.highsnobiety.com/p/sneaker-essential-styles/)\n- [Ape to Gentleman — Footwear Care and Longevity Principles](https://www.apetogentleman.com/high-end-shoe-care/)",
      en: "Plenty of closets hold six or seven impulse sneaker buys yet still rely on one worn-out pair every Monday morning. Editorial guides from Highsnobiety and long-running style forums agree on one rule: a dependable rotation depends on distinct roles, not shelf count. When three silhouettes cover different dress codes and street surfaces, getting dressed becomes effortless.\n\n## Why three purposeful pairs beat ten impulse buys\n\nWearing the same sneakers back-to-back traps daily humidity inside the lining and compresses foam midsoles before they can rebound. Rotating three pairs lets each shoe air out for at least a full day—a big advantage in Vietnam's warm humidity. Better yet, splitting your rack into a clean leather court shoe, a cushioned retro runner, and an easy canvas low-top covers everything from client meetings to rainy scooter errands.\n\n## Pair 1: the clean leather court sneaker for smart-casual days\n\nA slim leather low-top in white or warm cream bridges office polish and relaxed street wear. Minimalist panels and clean stitching sit naturally beneath straight khaki trousers or smart chinos, keeping meetings approachable without looking sloppy. Pair it with a neutral knit polo and a structured leather tote for a reliable weekday uniform.\n\n## Pair 2: the retro runner for long commutes and walking days\n\nFlat vulcanized soles wear on your arches during ten-hour days across town. A heritage mesh-and-suede runner adds cushioning for long walks while its slightly fuller profile balances wide-leg or volume trousers cleanly, preventing wide hems from dragging along the pavement.\n\n## Pair 3: breathable canvas or slip-ons for weekends and damp streets\n\nSudden tropical showers turn delicate suede into an instant liability. Keep a low-profile canvas sneaker in classic black or muted earth tones as your weekend workhorse. Lightweight uppers dry quickly after damp commutes and look effortlessly natural with heavyweight boxy tees and straight indigo denim.\n\n## A clean women’s rotation: court lows and canvas Mary Janes\n\nThe same three-role logic translates cleanly to womenswear with slightly slimmer ankle profiles. Pair soft beige court sneakers with crisp button-downs and midi skirts at the office, swap to canvas Mary Janes for gallery strolls, and keep an easy everyday lace-up by the door.\n\n## Three habits that keep sneakers fresh in humid weather\n\nNever seal warm or damp shoes inside a closed cabinet right after returning home—loosen the laces and let them air out overnight first. Slip wooden shoe trees or clean paper inside leather uppers to soften toe creases, and wipe road dust off rubber midsoles the same evening before stains set.\n\n## Sources\n\n- [Highsnobiety — The 5 Sneaker Styles Every Man Needs In His Rotation](https://www.highsnobiety.com/p/sneaker-essential-styles/)\n- [Ape to Gentleman — Footwear Care and Longevity Principles](https://www.apetogentleman.com/high-end-shoe-care/)",
      ja: "SNSで見かけた配色に惹かれてスニーカーを買い足したのに、毎朝履くのは結局いつもの1足だけ——そんな経験は少なくありません。Highsnobietyなどのファッション誌やメンズウェアのコミュニティが共通して挙げる結論は明快です。実用的なシューズボックスに必要なのは足数ではなく、シーンごとに明確な役割を持たせることです。\n\n## トレンドの10足より厳選3足が優れている理由\n\n同じ靴を毎日連続で履くとミッドソールのフォームが復元する暇がなくなり、ベトナムの湿気や汗がインソールに溜まりやすくなります。3足を1日おきに回すだけで、それぞれの靴に24時間以上の通気時間を確保できます。さらに、ミニマルなレザー、レトロランナー、軽量キャンバスという3つの異なるフォルムを揃えれば、朝の会議から週末の街歩きまで無理なくカバーできます。\n\n## 1足目：オフィスや打ち合わせに映えるミニマルなレザーコートスニーカー\n\nビジネスカジュアルと日常着をつなぐ1足です。白やアイボリーのすっきりとしたローカットレザーは、ストレートチノやスラックスに軽やかさを添えながら会議の場でもきちんと感を保ちます。大きなロゴや厚すぎるソールを避け、明るい色のポロシャツとレザートートを合わせれば平日スタイルが完成します。\n\n## 2足目：移動や歩行が多い日に頼れるレトロランニングシューズ\n\n朝から夜まで予定が詰まった日や外回りが多い日は、薄いバルカナイズドソールのキャンバス靴だと踵が疲れやすくなります。そこで活躍するのが厚めのクッションソールとメッシュ×スエードのアッパーを持つレトロランナーです。履き心地の良さに加え、適度なボリューム感がトレンドのワイドパンツやゆったりめのチノパンの裾を自然に受け止めてくれます。\n\n## 3足目：週末や雨上がりでも気負わず履けるキャンバス＆スリッポン\n\n夕立が多い都市部では、繊細なスエードを毎日履くのは大変です。ニュートラルカラーや落ち着いたオリーブのローカットキャンバスは足取りが軽く、ちょっとした外出にもさっと履けて、水たまりを踏んでも乾きが早いのが魅力。ボクシーなTシャツとストレートデニムに合わせると、履き込むほどに自然な味わいが出ます。\n\n## ウィメンズ向けの3足ローテーション：軽やかさと抜け感を意識\n\nレディースのワードローブでも基本は同じですが、ロングスカートやワイドパンツに合うよう足首周りがすっきりしたフォルムを選ぶのがポイントです。オフィスにはシャツとミディ丈スカートに合うベージュのローカットレザー、街歩きには丸みのあるキャンバス製メリージェーン、そして玄関には気負わず履けるシンプルな布靴を用意しておきましょう。\n\n## 湿気の多い気候でスニーカーを長持ちさせる3つの習慣\n\n帰宅直後に湿った靴を密閉された靴箱へしまわず、靴ひもを少し緩めて風通しの良い場所で一晩陰干ししましょう。次に、木製シューツリーや無地の紙を詰めてつま先の深い履きジワを防ぎます。最後に、ラバーソールの泥やホコリはその日のうちに濡れタオルで拭き取ることで、黄ばみや定着汚れを防げます。\n\n## 参考リンク\n\n- [Highsnobiety — The 5 Sneaker Styles Every Man Needs In His Rotation](https://www.highsnobiety.com/p/sneaker-essential-styles/)\n- [Ape to Gentleman — Footwear Care and Longevity Principles](https://www.apetogentleman.com/high-end-shoe-care/)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Đôi 1 — Sneaker da tối giản cho ngày đi làm",
          en: "Pair 1: Clean Leather Court Sneakers for Workdays",
          ja: "1足目 — 仕事の日を整えるミニマルなレザーコートスニーカー",
        },
        productIds: [53, 2407, 866, 2212],
        stylingNote: {
          vi: "Giày da trắng tối giản đi cùng áo polo kem, quần kaki đen đứng và túi tote da tạo nét lịch sự không gò bó.",
          en: "Minimal white court leather pairs smoothly with a cream polo, black khakis, and a leather tote for relaxed office polish.",
          ja: "白のミニマルなレザースニーカーにクリーム色のポロシャツ、黒のストレートチノ、レザートートを合わせた肩肘張らないオフィスカジュアル。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Đôi 2 — Retro Runner êm chân cho ngày di chuyển nhiều",
          en: "Pair 2: Cushioned Retro Runners for Busy Commutes",
          ja: "2足目 — よく歩く日に頼れるクッション性の高いレトロランナー",
        },
        productIds: [65, 518, 387, 4149],
        stylingNote: {
          vi: "Đế êm của giày chạy cổ điển cân bằng tốt với quần ống rộng màu be, sơ mi Oxford và túi đeo vai gọn nhẹ.",
          en: "A cushioned suede-and-mesh runner anchors wide beige trousers, an Oxford shirt, and a lightweight cotton shoulder bag.",
          ja: "クラシックなランニングシューズの柔らかなソールが、ベージュのワイドパンツやオックスフォードシャツ、軽量ショルダーバッグと好バランス。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Đôi 3 — Canvas dễ khô cho cuối tuần & trời ẩm",
          en: "Pair 3: Quick-Drying Canvas for Weekends",
          ja: "3足目 — 週末や雨の日にも頼れる速乾キャンバス",
        },
        productIds: [57, 4113, 4080, 4152],
        stylingNote: {
          vi: "Giày vải canvas kết hợp áo thun wash xanh rêu, jeans ống đứng và nón đen cho ngày dạo phố nhẹ chân.",
          en: "Low-profile canvas uppers team naturally with a washed-green tee, straight denim, and a black cap for easy weekends.",
          ja: "キャンバススニーカーにウォッシュ加工のオリーブTシャツ、ストレートデニム、黒キャップを合わせた軽快な休日スタイル。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Gợi ý xoay vòng cho nữ: Court Low & Mary Jane",
          en: "Women’s Clean Rotation: Court Low & Mary Jane",
          ja: "ウィメンズ向け：コートローカット＆メリージェーン",
        },
        productIds: [272, 3098, 2617, 2499],
        stylingNote: {
          vi: "Luân phiên sneaker nữ màu be và Mary Jane vải kem khi phối sơ mi gọn cùng chân váy dài qua gối.",
          en: "Alternate beige court sneakers and cream canvas Mary Janes alongside a crisp shirt and flowing midi skirt.",
          ja: "ベージュのレザースニーカーとクリーム色のキャンバス製メリージェーンを、端正なシャツとミディスカートに合わせて交互に楽しめます。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "layering-mua-thu-dong-cho-khi-hau-viet-nam",
    category: "xu-huong-bo-suu-tap",
    categoryName: {
      vi: "Xu hướng & BST",
      en: "Trends & Collections",
      ja: "トレンド＆コレクション",
    },
    title: {
      vi: "Layering mùa thu đông cho khí hậu Việt Nam: mặc nhiều lớp mà không bí",
      en: "Autumn-Winter Layering for Vietnam’s Climate: Depth Without Overheating",
      ja: "ベトナムの気候に合う秋冬レイヤリング：蒸れずに奥行きを出す重ね着術",
    },
    dek: {
      vi: "Cách phối lớp thông minh từ nắng ấm Sài Gòn đến gió se lạnh Hà Nội với những thiết kế dễ cởi mở trong BST Thu Đông 2026.",
      en: "Smart multi-layer dressing tailored from mild Saigon evenings to crisp Hanoi winds using breathable pieces from Autumn Winter 2026.",
      ja: "温暖なホーチミンの夜から冷たい風が吹くハノイまで、2026年秋冬コレクションの着脱しやすいアイテムで快適に乗り切る重ね着ガイド。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-24",
    collectionSlug: "thu-dong-2026",
    coverImage: "/journal/layering-mua-thu-dong-cho-khi-hau-viet-nam.jpg",
    coverAlt: {
      vi: "Hai bạn trẻ Việt Nam phối bomber chàm và hoodie kéo khóa trên sân thượng lúc chiều se lạnh",
      en: "Two young Vietnamese models in autumn-winter layers on an overcast rooftop terrace at dusk",
      ja: "肌寒い夕暮れの屋上でインディゴのボンバージャケットとジップパーカーを重ね着した2人のモデル",
    },
    body: {
      vi: "Phần lớn cẩm nang layering trên mạng thường mặc định cái lạnh âm độ với áo cổ lọ dày, len cừu và trench coat dài chạm gối—những công thức gần như bất khả thi khi bước ra đường phố Việt Nam. Ở đây, mùa thu đông là câu chuyện của biên độ nhiệt trong ngày: sáng sớm và tối muộn se lạnh, trưa vẫn hửng nắng, còn văn phòng thì bật điều hòa đều. Để mặc nhiều lớp đẹp mà không bức bối, bí quyết nằm ở độ thoáng của lớp trong và tính linh hoạt của lớp ngoài.\n\n## Lớp lót mỏng biết thở là nền tảng\n\nSai lầm phổ biến nhất khi phối lớp là mặc áo thun quá dày bên trong áo khoác có lót, khiến cơ thể bí hơi ngay khi ngồi trong quán đông người. Thay vào đó, hãy chọn áo dài tay dệt lưới waffle hoặc thun boxy tay dài chất cotton vừa phải. Bề mặt dệt waffle tạo những rãnh nhỏ lưu thông khí tự nhiên, giữ ấm vừa đủ lúc gió thổi mà không gây nặng người. Khi chọn lớp lót có độ dài tay hơi chồm nhẹ qua cổ tay áo khoác khoảng một đốt ngón tay, bộ đồ sẽ có điểm nhấn rất tinh tế mà không cần thêm phụ kiện.\n\n## Khóa kéo hai chiều: chi tiết nhỏ cứu cả bộ đồ\n\nVới khí hậu chuyển nhiệt nhanh như Sài Gòn hay Đà Nẵng, áo khoác zip-up khóa hai chiều tiện hơn hẳn áo chui đầu. Kéo mở nhẹ phần gấu áo khi ngồi xe máy hoặc ngồi ghế làm việc giúp tà áo không bị phồng cộm ở bụng, đồng thời hé lộ lớp áo thun xanh baby blue hay kem bên trong để bộ đồ có chiều sâu thị giác ngay lập tức. Chỉ một thao tác kéo nhẹ cũng đủ thay đổi phom dáng từ kín đáo sang phóng khoáng.\n\n## Công thức 2 lớp cho Sài Gòn và miền Nam\n\nBạn không cần cố nhồi ba lớp áo giữa trời 26°C. Chỉ cần một chiếc áo dài tay phom boxy đi cùng hoodie zip hai chiều và quần jeans ống đứng là đủ độ dày dặn cho buổi tối gió sông hay rạp chiếu phim. Nếu trưa trời nóng lên, chiếc hoodie zip dễ dàng cởi ra vắt qua vai hoặc cất vào cốp xe mà lớp áo dài tay bên trong vẫn đứng phom độc lập, không bị nhăn nhúm hay lộ vẻ áo lót.\n\n## Công thức 3 lớp cho gió mùa Hà Nội và Đà Lạt\n\nKhi nhiệt độ xuống dưới 20°C hoặc có gió bấc, hãy tăng độ giữ nhiệt bằng nguyên tắc trong thoáng – giữa giữ ấm – ngoài cản gió. Áo waffle dài tay mặc trong cùng, giữa là hoodie nỉ hoặc áo zip raglan, ngoài cùng là áo khoác bomber chất liệu đứng phom hoặc jacket dù. Kết hợp cùng quần nỉ dáng rộng hoặc quần poly thể thao để giữ tổng thể cân đối từ trên xuống dưới, tránh tình trạng phần thân trên đồ sộ trong khi ống quần lại quá bó.\n\n## Chơi bề mặt chất liệu để lớp áo tách bạch\n\nKhi mặc hai đến ba lớp cùng tông trầm như đen, xám hay rêu, điều giúp bộ đồ không bị dính thành một mảng tối là sự khác biệt về chất vải. Áo khoác satin mềm có độ bóng nhẹ đặt cạnh hoodie nỉ mờ và quần jeans cúc bấm thô sẽ tự động tạo ranh giới rõ ràng giữa từng lớp. Đó cũng là cách nhanh nhất để nâng tầm những món đồ quen thuộc vào buổi tối cuối tuần.\n\n## Khám phá trọn vẹn nhịp phối đồ cuối năm\n\nToàn bộ các phom áo khoác bomber, hoodie zip hai chiều, áo dài tay waffle và quần jeans ống đứng trong bài đều nằm trong [BST Thu Đông 2026](/bo-suu-tap/thu-dong-2026), được chọn lọc riêng cho tiết trời giao mùa tại Việt Nam. Bạn có thể bắt đầu từ một chiếc áo khoác ngoài dễ phối nhất rồi ghép dần với các lớp áo lót có sẵn.",
      en: "Most layering guides online assume sub-zero winters—heavy turtlenecks, thick wool coats, and scarves that become unbearable five minutes into a Vietnamese afternoon. Locally, autumn and winter are defined by daily temperature swings: crisp mornings, sunny lunches, chilly scooter rides after dark, and steady office air conditioning. Successful layering here depends on breathable base pieces and outer layers you can adapt on the go.\n\n## Start with a breathable base layer\n\nThe quickest way to overheat is trapping a heavy fleece tee under a lined jacket. Choose a waffle-mesh long-sleeve or a mid-weight cotton boxy long-sleeve instead. Waffle textures trap tiny pockets of warmth during breezy commutes while letting heat escape once you step indoors, and letting the cuff peek slightly past your jacket sleeve creates effortless visual detail.\n\n## Why two-way zippers matter more than thickness\n\nIn milder southern weather, a two-way zip hoodie outperforms a heavy pullover every time. Unzipping slightly from the bottom keeps the hem from bunching on a motorbike and flashes the baby-blue or off-white tee underneath, adding visual depth without extra bulk or warmth.\n\n## Two-layer ease for Saigon evenings\n\nAt twenty-six degrees, two well-proportioned pieces are plenty. Pair a baby-blue boxy long-sleeve with a structured two-way zip hoodie and straight denim jeans. When afternoon sun warms up, shed the outer zip over your shoulders or tuck it away while the long-sleeve stands strong on its own.\n\n## Three-layer warmth for Hanoi winds and Da Lat nights\n\nWhen temperatures dip below twenty degrees, switch to a simple three-tier system: breathable waffle base, insulating fleece hoodie or raglan zip layer, and a wind-blocking bomber jacket on top. Balance the volume below with relaxed poly trousers or olive commando sweatpants so the silhouette never looks top-heavy.\n\n## Mix textures so dark layers stay distinct\n\nWhen stacking charcoal, black, and olive pieces, contrasting fabrics prevent the outfit from flattening into one dark block. A subtly lustrous satin souvenir jacket over matte fleece and crisp multi-button denim separates each layer cleanly for weekend nights.\n\n## Explore the full seasonal edit\n\nEvery bomber, two-way zip hoodie, waffle top, and denim cut featured below belongs to our [Autumn Winter 2026 collection](/bo-suu-tap/thu-dong-2026), curated specifically for Vietnam's transitional weather. Pick one dependable outer jacket first and build around the base layers you already wear.",
      ja: "ネット上のレイヤリング特集の多くは氷点下の冬を前提に、厚手のタートルネックや重いウールコートを勧めていますが、ベトナムの街ではそのまま着ると数分で暑くなってしまいます。この地域の秋冬は1日の寒暖差が大きく、朝晩は涼しく日中は晴れ、オフィスは冷房が効いています。快適に重ね着を楽しむ秘訣は、通気性の良いインナーと着脱しやすいアウターのバランスです。\n\n## ベースは通気性の高い薄手インナーから\n\n重ね着で最もやりがちな失敗は、裏地付きジャケットの下に厚手のTシャツを着込んで室内で蒸れてしまうことです。代わりにワッフル編みや適度な厚みのボクシーなロンTを選びましょう。ワッフル地の凹凸が風のある道中ではほどよく保温し、室内では熱を逃がしてくれます。袖口からインナーを少しだけ覗かせると、アクセサリーなしでも洗練された印象になります。\n\n## 厚みよりも便利な「ダブルジップ」の工夫\n\n気温変化が速いホーチミンやダナンでは、プルオーバーよりもダブルジップ仕様のパーカーが活躍します。バイクに乗る際やデスクに座る際に下側のファスナーを少し開ければ裾のもたつきを防げると同時に、中のベビーブルーやオフホワイトのインナーが見えて視覚的な奥行きが生まれます。\n\n## ホーチミン・南部向けの2レイヤースタイル\n\n気温26℃前後なら3枚も重ねる必要はありません。ボクシーシルエットのロンTにダブルジップパーカーを羽織り、ストレートジーンズを合わせるだけで夜の川風や映画館にちょうど良いバランスに仕上がります。日中に暖かくなったらパーカーを肩掛けするかバッグにしまい、ロンT1枚でもきれいなシルエットを保てます。\n\n## ハノイの季節風やダラットの夜に効く3レイヤー\n\n20℃を下回る日や北風が吹く日は、「通気インナー＋保温ミドル＋防風アウター」の3層が安心です。ワッフルロンTの上にフリースパーカーやラグランジップを重ね、外側にハリのあるボンバージャケットを合わせます。ボトムスはゆったりしたポリパンツやスウェットパンツでボリュームを整え、上半身だけが重くならないよう調整しましょう。\n\n## 素材感のコントラストでダークトーンを立体的に\n\n黒、グレー、オリーブなど落ち着いた色を複数重ねるときは、生地の表面感を変えると重たく見えません。ほのかな光沢のあるサテンのスカジャンをマットなスウェットや無骨なマルチボタンデニムと合わせれば、同系色でも各レイヤーがくっきり際立ちます。\n\n## 季節のコレクションをチェック\n\nこの記事で紹介したボンバージャケット、ダブルジップパーカー、ワッフルロンT、ストレートデニムはすべて[2026年秋冬コレクション](/bo-suu-tap/thu-dong-2026)にラインナップされています。まずは合わせやすいアウター1着から、手持ちのインナーと組み合わせてみてください。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Layering 2 lớp nhẹ cho tối Sài Gòn",
          en: "Light 2-Layer Saigon Evening",
          ja: "ホーチミンの夜に合う軽やかな2レイヤー",
        },
        productIds: [4079, 4090, 4080],
        stylingNote: {
          vi: "Thun dài tay baby blue mặc trong hoodie zip hai chiều, phối jeans ống đứng cho buổi tối thoáng nhẹ.",
          en: "Layer a baby-blue boxy long-sleeve under a 2-way zip hoodie and straight denim for breezy nights.",
          ja: "ベビーブルーのボクシーロンTにダブルジップパーカーを重ね、ストレートデニムで軽やかにまとめた夜の定番コーデ。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Gió se lạnh Hà Nội: Waffle + Bomber",
          en: "Hanoi Breeze: Waffle + Tactical Bomber",
          ja: "ハノイの涼風に：ワッフル＋タクティカルボンバー",
        },
        productIds: [4073, 4088, 4075],
        stylingNote: {
          vi: "Áo lưới waffle đen thoáng khí đi cùng bomber MA-1 cản gió và quần dài ống suông.",
          en: "Breathable black waffle mesh paired with an MA-1 bomber and straight poly trousers blocks chilly wind cleanly.",
          ja: "通気性のある黒ワッフルメッシュに防風MA-1ボンバーとストレートパンツを合わせ、冷たい風をしっかりガード。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Đêm lạnh Đà Lạt: Hoodie + Bomber đứng phom",
          en: "Cold Evening: Fleece Hoodie + Bomber",
          ja: "ダラットの冷え込みに：フリースパーカー＋ボンバー",
        },
        productIds: [4077, 4074, 4086],
        stylingNote: {
          vi: "Phối hoodie nỉ dày dưới áo bomber và quần sweatpants rêu để giữ ấm trọn vẹn mà vẫn gọn dáng.",
          en: "Stack a heavyweight hoodie under a structured bomber with olive sweatpants for warm, balanced volume.",
          ja: "厚手のフリースパーカーの上にハリのあるボンバーを羽織り、オリーブのスウェットパンツで暖かく均整の取れたシルエットに。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Cuối tuần nổi bật: Satin Souvenir + Zip Hoodie",
          en: "Weekend Statement: Satin Jacket + Zip Hoodie",
          ja: "週末の主役に：サテンジャケット＋ジップパーカー",
        },
        productIds: [4083, 4081, 4084],
        stylingNote: {
          vi: "Áo khoác satin mềm khoác ngoài zip hoodie raglan và jeans cúc bấm tạo điểm nhấn thú vị khi dạo phố tối.",
          en: "A satin souvenir jacket over a raglan zip hoodie and multi-button straight jeans adds relaxed evening texture.",
          ja: "サテンのスカジャンをラグランジップパーカーとマルチボタンデニムに重ねて、夜の街に映える質感のコントラストを。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "chon-phom-vua-van-duong-vai-va-ong-quan",
    category: "phoi-do",
    categoryName: {
      vi: "Phối đồ",
      en: "Styling Guides",
      ja: "スタイリング",
    },
    title: {
      vi: "Cách chọn phom vừa vặn: đường vai áo, độ dài tay và độ gãy ống quần",
      en: "Getting Fit Right: Shoulder Seams, Sleeve Length, and Trouser Break Explained",
      ja: "ジャストフィットの基準：肩のライン、袖丈、パンツの裾クッションの選び方",
    },
    dek: {
      vi: "Một món đồ vừa mức giá nhưng đúng đường vai và độ dài gấu quần luôn sang hơn hẳn đồ đắt tiền bị sai tỉ lệ—hướng dẫn đọc phom thực tế từ các cộng đồng menswear quốc tế.",
      en: "Inexpensive pieces with clean shoulders and proper trouser hems routinely outshine pricier ill-fitting clothes—a practical breakdown drawn from classic fit guides.",
      ja: "高価でもサイズが合わない服より、肩の位置と裾の長さが整った手頃な一着のほうがずっと洗練されて見えます。海外メンズウェアの定番基準をもとに解説します。",
    },
    readingMinutes: 6,
    publishedAt: "2026-11-23",
    collectionSlug: null,
    coverImage: "/journal/chon-phom-vua-van-duong-vai-va-ong-quan.jpg",
    coverAlt: {
      vi: "Người mẫu nam Việt Nam thử áo sơ mi Oxford xanh và áo khoác nâu đất với quần kaki kem gãy nhẹ trên giày trắng trong phòng thay đồ sáng nắng",
      en: "Young Vietnamese man in a cornflower-blue Oxford shirt, terracotta chore overshirt, and sand chinos breaking cleanly over cream sneakers inside a sunlit wardrobe studio",
      ja: "明るい試着室でブルーのオックスフォードシャツ、テラコッタのワークジャケット、白スニーカーにきれいにかかるサンド色のチノパンを試着する男性モデル",
    },
    body: {
      vi: "Trên các diễn đàn thời trang nam lớn như r/malefashionadvice hay chuyên trang Put This On, câu nói được nhắc lại nhiều nhất không phải về thương hiệu mà là về phom dáng: một chiếc áo vừa đúng điểm vai và một chiếc quần có độ dài gấu gọn gàng có thể nâng giá trị thị giác của cả bộ đồ lên gấp đôi. Ngược lại, ngay cả vải tốt đến đâu cũng mất nét khi vai áo trễ xuống bắp tay hay ống quần dồn đống quanh mắt cá.\n\n## Vì sao người mặc luôn bắt đầu kiểm tra từ cầu vai\n\nNếu bạn chỉ có ba mươi giây trước gương ở phòng thử đồ hoặc khi nhận hàng online, hãy nhìn thẳng vào phần vai trước tiên. Với áo sơ mi cổ điển, áo khoác đứng phom và blazer, đường may nối tay áo là chi tiết khó sửa nhất và tốn kém nhất ở tiệm may. Khi đứng thả lỏng hai tay, phần vải ở thân áo nên xuôi nhẹ theo sườn mà không kéo nhăn thành hình chữ X ở cúc ngực, đồng thời phía sau lưng không bị phồng túi vải thừa quá nhiều.\n\n## Đường vai đứng (set-in) và vai thả (drop-shoulder)\n\nBiết phân biệt hai kiểu thiết kế vai sẽ giúp bạn tránh mua nhầm size. Với áo sơ mi Oxford hay áo khoác may đo truyền thống (set-in), đường may cầu vai phải nằm gọn ngay trên phần xương vai gặp cánh tay; nếu tụt xuống quá một đốt ngón tay, tay áo sẽ bị thừa và tạo cảm giác mượn áo người khác. Ngược lại, với áo thun boxy hoặc jacket dáng rộng hiện đại cố tình cắt vai thả (drop-shoulder), hãy kiểm tra độ dài thân áo: thân áo nên dừng quanh nửa khóa quần hoặc chạm hông để vai rộng trông có chủ đích thay vì bị luộm thuộm.\n\n## Độ dài tay áo và thân áo để không nuốt vóc dáng\n\nTay áo sơ mi chuẩn thường kết thúc ngay gốc ngón tay cái khi buông tay dọc thân, đủ dài để khi gập khuỷu tay cầm vô-lăng hay gõ bàn phím thì cổ tay áo không bị giật tụt quá sâu lên cẳng tay. Nếu bạn mặc sơ mi cùng áo khoác nhẹ bên ngoài, hãy để cổ tay áo sơ mi ló nhẹ khoảng nửa đến một phân so với tay áo khoác—chi tiết nhỏ này tạo cảm giác tỉ mỉ rõ rệt. Với người có chiều cao trung bình tại Việt Nam, áo khoác dáng lửng chạm cạp quần hoặc qua mông nhẹ giúp đôi chân giữ được tỉ lệ thoáng thay vì bị thân áo che kín.\n\n## Độ gãy ống quần (trouser break): chọn điểm chạm cổ giày\n\n\"Độ gãy\" (break) chỉ nếp gấp ngang nhẹ hình thành nơi gấu quần chạm lên mu bàn chân. Theo các thợ may và chuyên gia tại Put This On, bạn có ba lựa chọn rõ ràng tùy dáng quần:\n\n- **Không gãy (no break):** gấu quần vừa chạm nhẹ mép trên cổ giày, đường ống thẳng tắp, rất hợp quần kaki ống gọn đi cùng sneaker da tối giản.\n- **Gãy nhẹ một phần tư (quarter break):** gấu quần phủ xuống lưng giày tạo duy nhất một nếp lượn mềm, dễ mặc nhất cho cả quần âu, quần kaki hằng ngày lẫn quần ống suông.\n- **Độ rũ rộng (full drape):** dành riêng cho quần jeans hoặc quần ống rộng chất liệu dày như denim, nơi ống quần thả rộng qua mu giày mà không bị bó túm lại ở bắp chân.\n\n## Sửa đồ cơ bản tại tiệm may gần nhà: chi phí nhỏ, khác biệt lớn\n\nQuần áo may sẵn luôn được cắt theo số đo trung bình nên hiếm khi vừa in chiều dài chân từng người. Trước khi loại một chiếc quần kaki hay jeans mới vì ống hơi dài, hãy nhớ rằng việc lên lai hoặc bóp nhẹ ống dưới ở tiệm sửa đồ đầu ngõ rất nhanh và tiết kiệm. Lưu ý quan trọng khi đi cắt gấu: luôn mang theo đúng đôi giày bạn hay đi nhất với chiếc quần đó và kéo cạp quần đúng vị trí mặc thật để người thợ ghim chiều dài chuẩn xác ngay lần đầu.\n\n## Nguồn tham khảo\n\n- [Put This On — A Bespoke Shirtmaker On How A Shirt Should Fit](https://putthison.com/a-bespoke-shirtmaker-on-how-a-shirt-should-fit/)\n- [Put This On — How Much Should My Pants Break?](https://putthison.com/pantslength/)\n- [Put This On — A Basic Guide on Alterations](https://putthison.com/a-basic-guide-on-alterations/)\n- [Die, Workwear! — Proportions and Layering Room](https://dieworkwear.com/2023/04/19/living-legend-an-interview-with-yukio-akamine/)",
      en: "Ask seasoned readers on r/malefashionadvice or Put This On what elevates an everyday outfit fastest, and the answer rarely involves an expensive label—it is fit. An affordable shirt that sits squarely on your shoulders and trousers tailored cleanly to your shoes always look sharper than luxury pieces with sagging seams and bunched hems.\n\n## Why every fit check starts at the shoulder seam\n\nWhenever you step into a fitting room or unpack an online order, inspect the shoulders first. On structured shirts and jackets, shoulder width is the hardest and costliest area to alter later. With your arms resting naturally at your sides, fabric across the chest should drape smoothly without X-shaped pulling at the buttons or heavy pooling behind the neck.\n\n## Structured set-in seams versus relaxed drop-shoulders\n\nSeparating classic cuts from contemporary streetwear prevents sizing guesswork. On a traditional set-in Oxford shirt or tailored jacket, the armhole seam should sit right where your shoulder bone meets your upper arm; letting it spill over softens into sloppiness. By contrast, boxy streetwear tees and casual flight jackets intentionally drop the shoulder seam onto the upper arm—so keep the body length cropped around hip level to keep relaxed volume intentional.\n\n## Sleeve length and hem balance for cleaner proportions\n\nA well-proportioned long-sleeve shirt finishes right around the base of your thumb—long enough not to ride awkwardly up your forearm when riding a scooter or typing, yet neat enough that half a centimeter of cuff shows beneath an overshirt or jacket. Keep outer layers around belt-to-mid-hip length so your upper half never visually swallows your legs.\n\n## Trouser break decoded: where the hem meets your shoes\n\n\"Break\" simply describes the horizontal crease formed where your trouser hem rests on top of your shoes. Classic menswear tailors break it into three practical options:\n\n- **No break:** the hem barely kisses the top of the shoe with an uninterrupted vertical line—sharp with slim or straight khakis and low leather sneakers.\n- **Slight or quarter break:** a single gentle crease rests lightly over the laces—the most versatile standard for everyday chinos and office trousers.\n- **Full drape:** reserved for heavier wide-leg denim or relaxed trousers whose wider opening falls smoothly around chunky sneakers without bunching above the ankle.\n\n## Simple local alterations that transform off-the-rack clothes\n\nReady-to-wear garments follow standardized blocks rather than your exact leg length. Instead of settling for scrunched cuffs, a quick hem or sleeve tweak at a neighborhood alterations tailor delivers 90 percent of custom polish for a fraction of the price. Just remember to wear the exact shoes and waist height you plan to pair with the trousers before your tailor pins the hem.\n\n## Sources\n\n- [Put This On — A Bespoke Shirtmaker On How A Shirt Should Fit](https://putthison.com/a-bespoke-shirtmaker-on-how-a-shirt-should-fit/)\n- [Put This On — How Much Should My Pants Break?](https://putthison.com/pantslength/)\n- [Put This On — A Basic Guide on Alterations](https://putthison.com/a-basic-guide-on-alterations/)\n- [Die, Workwear! — Proportions and Layering Room](https://dieworkwear.com/2023/04/19/living-legend-an-interview-with-yukio-akamine/)",
      ja: "r/malefashionadviceやPut This Onといったメンズウェアの専門メディアで「普段着を最も早く格上げする要素は何か」と問われれば、答えはブランド名ではなく「サイズ感とシルエット」です。肩の位置がぴったり合い、靴に合わせて裾の長さが整えられた手頃な服は、高価でもだらしなく見える服を簡単に上回ります。\n\n## 試着チェックをまず「肩線」から始める理由\n\n試着室でもオンライン購入後の確認でも、最初に鏡で見るべきは肩の縫い目です。シャツやジャケットにおいて肩幅は後からのお直しが最も難しく費用もかかる箇所。腕を自然に下ろした状態で胸ボタンにX字の引っ張りジワが出ず、背中の首元にも余計な生地のたわみが溜まらないのが理想です。\n\n## セットインショルダーとドロップショルダーの見極め方\n\nクラシックな型紙と現代的なストリートシルエットを区別するとサイズ選びに失敗しません。定番のオックスフォードシャツやテーラードジャケット（セットイン）は、肩骨の端に縫い目が収まるのが正解です。一方、ボクシーなTシャツやフライトジャケット（ドロップショルダー）はあえて肩を落として着る設計なので、着丈が腰骨あたりに収まっていればリラックス感が意図的に見えます。\n\n## 脚長バランスを崩さない袖丈と着丈\n\n長袖シャツの袖丈は、腕を下ろしたときに親指の付け根あたりで止まる長さが目安です。バイクに乗ったりタイピングしたりしても袖が上がりすぎず、ジャケットを羽織った際に袖口から0.5〜1cmほど覗くと丁寧な印象になります。アウターはベルトからヒップ中ほどまでの丈に留めると脚の比率がきれいに保てます。\n\n## パンツの「クッション（break）」：裾と靴の接点を選ぶ\n\n「クッション」とは裾が靴の甲に当たってできる横ジワのことです。用途に合わせて次の3通りから選びましょう。\n\n- **ノークッション：** 裾が靴の履き口に軽く触れる程度で縦のラインが真っ直ぐ通ります。細身〜ストレートのチノパンとミニマルなレザースニーカーに好相性。\n- **クォーター（ハーフ）クッション：** 甲の上で1つだけ柔らかなたわみを作る最も汎用性の高い長さ。日常のチノやスラックスに最適です。\n- **フルドレープ：** 厚手のワイドデニムやバレルパンツ向け。広い裾口がボリュームスニーカーの上を覆うように落ち、足首で詰まらないのがポイントです。\n\n## 近所のお直し店を活用する小さな投資\n\n既製服は標準体型をもとに作られているため、股下がそのまま合うことは稀です。裾が長いからと諦める前に、街のお直し店で裾上げをすればわずかな費用でオーダー品に近い仕上がりになります。ピン打ちの際は必ず普段合わせる靴を履き、実際の腰位置で履いてから長さを決めてもらいましょう。\n\n## 参考リンク\n\n- [Put This On — A Bespoke Shirtmaker On How A Shirt Should Fit](https://putthison.com/a-bespoke-shirtmaker-on-how-a-shirt-should-fit/)\n- [Put This On — How Much Should My Pants Break?](https://putthison.com/pantslength/)\n- [Put This On — A Basic Guide on Alterations](https://putthison.com/a-basic-guide-on-alterations/)\n- [Die, Workwear! — Proportions and Layering Room](https://dieworkwear.com/2023/04/19/living-legend-an-interview-with-yukio-akamine/)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Đường vai đứng (Set-In): Oxford trắng + Kaki gọn",
          en: "Structured Set-In Shoulders: Pure Oxford & Straight Khakis",
          ja: "セットインショルダー：白オックスフォード＋ストレートチノ",
        },
        productIds: [91, 458, 54],
        stylingNote: {
          vi: "Sơ mi Oxford đứng vai phối quần kaki trơn gấu không gãy và sneaker cổ thấp giữ dáng dọc thẳng gọn gàng.",
          en: "A clean-shouldered Oxford shirt, plain straight khakis with zero pooling, and sleek low-tops keep lines crisp.",
          ja: "肩位置が整ったオックスフォードシャツにノークッションのストレートチノ、ローカットスニーカーで縦ラインを端正に。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Vai thả cân bằng: Crop Jacket + Wide Denim",
          en: "Balanced Drop-Shoulder: Cropped Jacket & Wide Denim",
          ja: "均整の取れたドロップショルダー：ショート丈ジャケット＋ワイドデニム",
        },
        productIds: [401, 4101, 841, 51],
        stylingNote: {
          vi: "Áo khoác dáng lửng màu be dừng ngang hông giúp vai thả vẫn rõ tỉ lệ chân khi đi cùng jeans xanh ống rộng.",
          en: "A hip-cropped beige flight jacket anchors drop-shoulder ease over wide-fit blue denim and structured court lows.",
          ja: "腰位置で止まるベージュのショート丈ジャケットが、ワイドデニムとコートスニーカーとの脚長バランスを保ちます。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Quần ống suông gãy nhẹ: Sơ mi sọc + Quần Barrel",
          en: "Quarter Break & Easy Drape: Striped Oxford & Barrel Chinos",
          ja: "クォータークッション：ストライプシャツ＋バレルチノ",
        },
        productIds: [486, 98, 2144, 2239],
        stylingNote: {
          vi: "Quần kaki phom barrel rũ nhẹ trên giày loafer đen, phối sơ mi Oxford sọc và túi tote vải vừa vặn đi làm.",
          en: "Barrel-leg khaki trousers drape cleanly onto black skate loafers alongside a striped Oxford and medium canvas tote.",
          ja: "黒のローファーに自然にかかるバレルシルエットのチノパンを、ストライプシャツとキャンバストートで爽やかにまとめた通勤スタイル。",
        },
        afterSectionIndex: 3,
      },
    ],
  },
  {
    slug: "hom-nay-mac-gi-5-outfit-cho-tuan-moi",
    category: "hom-nay-mac-gi",
    categoryName: {
      vi: "Hôm nay mặc gì",
      en: "What to Wear Today",
      ja: "今日のコーデ",
    },
    title: {
      vi: "Hôm nay mặc gì: 5 outfit gọn gàng từ thứ Hai đến cuối tuần",
      en: "What to Wear Today: 5 Effortless Outfits from Monday to the Weekend",
      ja: "今日のコーデ：月曜から週末まで迷わない5つの着回しスタイル",
    },
    dek: {
      vi: "Năm công thức xoay vòng dễ mặc giúp bạn bước ra khỏi nhà đúng giờ mà vẫn giữ được nét chỉn chu từ bàn làm việc đến quán cà phê cuối tuần.",
      en: "Five repeatable outfit formulas designed to get you out the door on time while staying sharp from morning desk hours to weekend coffee.",
      ja: "忙しい朝でも迷わず出かけられて、平日のオフィスから週末のカフェまでスマートに過ごせる5つの定番スタイルをご紹介します。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-22",
    collectionSlug: null,
    coverImage: "/journal/hom-nay-mac-gi-5-outfit-cho-tuan-moi.jpg",
    coverAlt: {
      vi: "Hai nam thanh niên Việt Nam dạo bước dưới hàng cây nắng sớm trong trang phục polo kem và jacket kaki",
      en: "Two young Vietnamese men walking on a sunlit Saigon sidewalk in cream polo and khaki overshirt looks",
      ja: "朝日が差し込む並木道を、クリーム色のポロシャツとカーキのオーバーシャツで歩く2人の男性",
    },
    body: {
      vi: "Mở tủ đồ lúc 7 giờ sáng thứ Hai luôn là khoảnh khắc dễ làm người ta mất kiên nhẫn nhất. Không phải vì bạn thiếu quần áo, mà vì mọi thứ đều nằm rời rạc, chưa gắn vào một nhịp sinh hoạt cụ thể. Khi thời tiết thành phố đổi nhanh giữa nắng trưa gay gắt và điều hòa văn phòng mát lạnh, cách giải quyết nhẹ đầu nhất là chia sẵn năm khung trang phục theo nhịp độ từng ngày trong tuần.\n\n## Thứ Hai: gọn mắt để vào guồng nhanh\n\nĐầu tuần cần sự tỉnh táo và ít phân tâm nhất có thể. Thay vì loay hoay chọn sơ mi cần ủi kỹ, một chiếc áo polo dệt đứng phom màu kem kết hợp cùng quần kaki đen ống đứng sẽ cho tổng thể lịch sự ngay tức thì mà vẫn đủ thoáng khi chạy xe máy. Điểm mấu chốt nằm ở chiếc túi tote da vừa khổ laptop và đôi sneaker tối giản đen trắng để bước đi dứt khoát từ bãi xe lên thang máy.\n\n## Thứ Ba và thứ Tư: sơ mi thoải mái cho ngày họp nhiều\n\nGiữa tuần là lúc lịch gặp đối tác hoặc họp nhóm dày lên, nhưng điều đó không đồng nghĩa với việc phải mặc gò bó. Một chiếc sơ mi dài tay phom vừa thả nhẹ ngoài quần kaki trơn sáng màu hoặc trung tính sẽ giữ nét nhã nhặn suốt tám tiếng ngồi máy lạnh. Nếu phải di chuyển nhiều giữa các tầng hoặc chạy việc ngoài phố, đôi giày chạy bộ retro êm chân sẽ cứu cả buổi chiều mà không làm mất đi vẻ gọn gàng của phần thân trên.\n\n## Thứ Năm: đổi nhịp bằng bảng màu đất\n\nĐến thứ Năm, áo trắng quần đen bắt đầu tạo cảm giác lặp lại. Đây là lúc một chiếc sơ mi màu nâu bụi phối cùng quần jeans đen ống rộng phát huy tác dụng. Tông nâu đất làm tổng thể trông dịu và có chiều sâu hơn dưới ánh đèn văn phòng, còn độ rộng vừa phải của ống quần giúp bạn ngồi làm việc lâu không bị cấn. Chỉ cần giữ đôi giày màu xám tro trung tính là đủ cân bằng cả set đồ.\n\n## Thứ Sáu: từ bàn làm việc ra thẳng quán cà phê\n\nThứ Sáu cần một bộ đồ chịu được cả buổi họp sáng lẫn cuộc hẹn tối bất chợt. Công thức an toàn nhưng luôn mới là áo thun trắng phom boxy mặc bên trong, khoác ngoài chiếc áo kaki dáng lửng hoặc jacket công sở nhẹ. Buổi trưa ra ngoài chỉ cần cởi lớp áo khoác, tối đến khoác lại cùng quần jeans ống đứng và túi đeo vai vải cotton nhỏ gọn là bạn đã đổi xong không khí mà không cần về nhà thay đồ.\n\n## Cuối tuần: ưu tiên độ thả lỏng nhưng vẫn có khung\n\nNgày nghỉ không cần quá nghiêm túc, nhưng cũng đừng xuề xòa quá mức nếu bạn có hẹn ăn trưa hay dạo phố. Một chiếc áo thun raglan phối hai màu navy và kem đi cùng quần kaki dáng barrel tạo hiệu ứng phom tròn nhẹ rất dễ chịu khi cử động. Thêm chiếc mũ lưỡi trai đen và đôi sneaker cổ điển là bạn có một bộ đồ vừa vặn cho cả ngày đi bộ, chụp ảnh lẫn ngồi tán gẫu cùng bạn bè.\n\n## Mẹo giữ nhịp tủ đồ suốt cả tuần\n\nĐiều giúp năm công thức này vận hành trơn tru là khả năng hoán đổi chéo. Quần jeans thứ Sáu hoàn toàn có thể thay cho quần kaki thứ Hai, còn áo thun trắng boxy vẫn hợp khi mặc dưới chiếc sơ mi nâu của ngày thứ Năm. Khi các món đồ cơ bản đều xoay quanh những gam màu hiền và phom dáng rõ ràng, câu hỏi sáng nay mặc gì gần như tự có lời giải trước khi bạn kịp pha xong ly cà phê.",
      en: "Standing in front of your closet at seven on a Monday morning rarely fails because you lack clothes. It stalls because pieces sit on hangers without a clear weekday rhythm. In Vietnamese cities, where bright midday heat gives way to twenty-two-degree office air conditioning, the easiest fix is organizing five dependable templates around the energy of each day.\n\n## Monday: clean lines to set the pace\n\nStart the week with zero guesswork. Instead of wrestling with a crisp dress shirt and an iron, pair a structured cream polo with straight black khaki trousers. You get immediate polish that still breathes on a morning scooter commute. Finish with a medium leather tote that fits a laptop and clean black-and-white sneakers for an effortless transition from street to desk.\n\n## Tuesday and Wednesday: relaxed shirting for meeting days\n\nMidweek calendars fill up with team check-ins and client calls, yet stiffness is optional. An easy long-sleeve shirt worn untucked over plain regular-fit khakis stays neat through hours in chilled meeting rooms. Ground the look with cushioned retro runners so walking between buildings or running errands after work feels light on your feet.\n\n## Thursday: shift the mood with earth tones\n\nBy Thursday, crisp white and stark black begin to feel repetitive. Swap in a dusty brown shirt over wide-fit black denim. Warm earth tones soften the silhouette under office lighting, while generous trouser legroom keeps long desk sessions comfortable. Neutral grey sneakers tie the palette together without competing for attention.\n\n## Friday: desk to late-afternoon coffee\n\nFriday calls for versatility from nine-to-five into evening plans. Anchor a heavyweight white boxy tee under a relaxed khaki work jacket and straight indigo jeans. Shed the jacket at lunch when the sun peaks, then sling on a compact cotton shoulder bag after hours and head straight to your favorite corner cafe.\n\n## Weekend: relaxed volume with intention\n\nDays off welcome ease without sliding into sloppiness. A navy-and-cream raglan boxy tee paired with barrel-cut khaki pants creates gentle visual structure that moves freely. Add an unstructured black cap and timeless suede-and-mesh sneakers for an all-day uniform built for errands, gallery strolls, and slow lunches.\n\n## Keep the rotation interchangeable\n\nThese five outfits work because every piece swaps smoothly across days. Friday's straight denim pairs effortlessly with Monday's cream polo, while the white boxy tee layers cleanly under Thursday's brown shirt. Once your core pieces share calm tones and clear proportions, deciding what to wear takes seconds.",
      ja: "月曜の朝7時にクローゼットの前で迷ってしまうのは、服が足りないからではなく、曜日のリズムに沿った組み合わせが決まっていないからです。日中の強い日差しと冷房の効いたオフィスを行き来する都市生活では、あらかじめ曜日ごとの定番テンプレートを5つ用意しておくのが一番スマートです。\n\n## 月曜日：クリーンなラインで気持ちよくスタート\n\n週明けはアイロン掛けの手間がいらない装いが便利です。程よいハリのあるクリーム色のポロシャツに黒のストレートチノを合わせれば、バイク通勤でも涼しく、オフィスでもきちんと見えるバランスがすぐ作れます。PCが入るレザートートとモノトーンのスニーカーで足元を引き締めましょう。\n\n## 火曜・水曜日：会議の多い日はリラックスシャツで\n\n打ち合わせや会議が増える週半ばでも、窮屈な服装は不要です。プレーンなチノパンの上に長袖シャツをアウトでさらりと着れば、冷房の効いた会議室でも清潔感を保てます。足元はクッション性のあるレトロランナーにしておけば、移動や退勤後の用事も軽快にこなせます。\n\n## 木曜日：アースカラーで気分をリフレッシュ\n\n木曜になると白と黒の定番配色が少し単調に感じられます。ダスティブラウンのシャツにワイドフィットの黒デニムを合わせて、柔らかな暖色を差し込みましょう。太めのシルエットは長時間のデスクワークでも快適で、ニュートラルなグレースニーカーが全体を整えてくれます。\n\n## 金曜日：仕事終わりからそのままカフェへ\n\n金曜日は日中の仕事から夜の予定まで対応できる汎用性が鍵。肉厚な白のボクシーTシャツにカーキのワークジャケットを羽織り、ストレートインディゴデニムを合わせます。昼の外出時はジャケットを脱ぎ、夕方からはコンパクトなコットンショルダーバッグを掛けてそのままカフェへ向かえます。\n\n## 週末：程よいリラックス感と輪郭のあるシルエット\n\n休日は楽な着心地を優先しつつ、だらしない印象は避けたいもの。ネイビー×クリームのラグランTシャツにバレルシルエットのチノパンを合わせれば、動きやすさと立体感が両立します。黒のキャップとクラシックなランニングスニーカーを添えれば、街歩きにぴったりの休日スタイルの完成です。\n\n## 1週間を通して着回せる仕組み\n\nこの5パターンが便利なのは、アイテム同士を自由に入れ替えられる点です。金曜のデニムは月曜のポロシャツとも相性が良く、白Tシャツは木曜のブラウンシャツのインナーにもなります。落ち着いた色味と整ったシルエットを軸にすれば、朝の服選びが数秒で終わります。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Thứ Hai gọn nhẹ (Office-Casual)",
          en: "Monday Office-Casual",
          ja: "月曜日のスマートカジュアル",
        },
        productIds: [2407, 866, 3112, 2212],
        stylingNote: {
          vi: "Áo polo kem phối kaki đen ống đứng, kèm túi tote da và sneaker tối giản để bước vào tuần mới thật gọn.",
          en: "Pair a cream polo with black khakis, a structured leather tote, and classic sneakers for an effortless Monday start.",
          ja: "クリーム色のポロシャツと黒チノに、レザートートとクラシックスニーカーを合わせた爽やかな週明けスタイル。",
        },
        afterSectionIndex: 0,
      },
      {
        title: {
          vi: "Thứ Ba – Tư thanh lịch (Smart Commuter)",
          en: "Midweek Smart Commuter",
          ja: "火・水曜日のスマート通勤スタイル",
        },
        productIds: [2379, 458, 65],
        stylingNote: {
          vi: "Sơ mi dài tay thả nhẹ ngoài quần kaki trơn, đi cùng giày chạy retro êm chân cho ngày di chuyển nhiều.",
          en: "Wear a crisp long-sleeve shirt over plain khaki trousers and cushioned retro runners for busy midweek schedules.",
          ja: "端正な長袖シャツにチノパン、クッション性に優れたレトロランナーを合わせた移動の多い日向けの着こなし。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Thứ Năm tông đất (Earth-Tone Shift)",
          en: "Thursday Earth-Tone Shift",
          ja: "木曜日のアースカラーコーデ",
        },
        productIds: [377, 842, 3113],
        stylingNote: {
          vi: "Sơ mi nâu bụi phối jeans đen ống rộng và sneaker xám tro giúp đổi nhịp nhẹ nhàng giữa tuần.",
          en: "A dusty brown shirt with wide black denim and grey sneakers brings calm warmth to the middle of the week.",
          ja: "ダスティブラウンのシャツとワイド黒デニムにグレースニーカーを合わせた、落ち着いた印象のミッドウィークコーデ。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Thứ Sáu tan làm đi cà phê (Desk-to-Coffee)",
          en: "Friday Desk-to-Coffee",
          ja: "金曜日の仕事後カフェスタイル",
        },
        productIds: [413, 471, 4080, 4149],
        stylingNote: {
          vi: "Thun trắng boxy khoác ngoài áo kaki, phối jeans đứng và túi đeo vai cotton gọn gàng cho buổi tối thứ Sáu.",
          en: "Layer a relaxed khaki jacket over a white boxy tee, straight denim, and a compact cotton bag for Friday plans.",
          ja: "白ボクシーTシャツにカーキジャケットを羽織り、ストレートデニムと軽量コットンバッグで仕上げた金曜コーデ。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Cuối tuần dạo phố (Weekend Relaxed)",
          en: "Weekend Relaxed",
          ja: "週末のリラックス街歩きスタイル",
        },
        productIds: [882, 98, 56, 4152],
        stylingNote: {
          vi: "Áo raglan navy-kem đi cùng quần barrel kaki, nón đen và sneaker cổ điển cho cuối tuần thoải mái.",
          en: "Match a navy-and-cream raglan tee with barrel khakis, a black cap, and classic runners for easy weekend movement.",
          ja: "ネイビー×クリームのラグランTとバレルチノに、黒キャップとクラシックランナーを合わせた軽快な休日コーデ。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "mac-dep-trong-khi-hau-nong-am-chat-lieu-va-layering",
    category: "xu-huong-bo-suu-tap",
    categoryName: {
      vi: "Xu hướng & BST",
      en: "Trends & Collections",
      ja: "トレンド＆コレクション",
    },
    title: {
      vi: "Mặc đẹp trong khí hậu nóng ẩm: chọn vải dệt thoáng và layering nhẹ cho phòng điều hòa",
      en: "Dressing for Heat and Humidity: Breathable Weaves and Light Layers for A/C Offices",
      ja: "高温多湿な気候の装い：通気性のある素材選びと冷房対策の軽やかレイヤリング",
    },
    dek: {
      vi: "Cách chọn mặt vải biết thở, bảng màu sáng phản nhiệt và công thức lớp áo cởi mở linh hoạt từ cái nắng 33°C ngoài phố đến phòng họp máy lạnh trong BST Xuân Hè 2026.",
      en: "Breathable open weaves, heat-reflecting tones, and light removable layers engineered for 33°C streets and 20°C offices from Spring Summer 2026.",
      ja: "外気温33℃の街中と20℃の冷房オフィスを快適に行き来するための、風を通す素材、涼しげな配色、着脱しやすい重ね着を2026年春夏コレクションからご提案。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-20",
    collectionSlug: "xuan-he-2026",
    coverImage: "/journal/mac-dep-trong-khi-hau-nong-am-chat-lieu-va-layering.jpg",
    coverAlt: {
      vi: "Hai bạn trẻ Việt Nam bước dưới mái vòm nắng trong trang phục áo dệt thưa xanh rêu, quần sáng màu và áo sơ mi xanh trời phối chân váy kem",
      en: "Two young Vietnamese models under sunlit stucco arches wearing a sage open-weave overshirt with sand trousers and a sky-blue camp shirt with an ivory midi skirt",
      ja: "日差しの差すアーチの下で、セージグリーンの透かし編みシャツとサンドパンツ、スカイブルーのシャツとアイボリーのスカートを着て歩く2人のモデル",
    },
    body: {
      vi: "Ở Việt Nam, mặc đẹp vào những tháng nắng nóng hay giai đoạn giao mùa ẩm ướt khó ở chỗ cơ thể liên tục chuyển giữa hai thái cực: cái nóng hầm hập trên yên xe máy lúc 12 giờ trưa và luồng gió điều hòa 20–22°C suốt buổi chiều văn phòng. Như các bài viết về trang phục mùa hè trên Put This On hay Die, Workwear! từng phân tích, sự thoáng mát không chỉ đến từ việc cắt ngắn quần áo, mà đến từ **cách sợi vải được dệt và khoảng hở giữa vải với làn da**.\n\n## Bí quyết nằm ở mặt dệt và khả năng thoát ẩm, không chỉ ở độ mỏng\n\nMột chiếc áo thun cotton dệt quá khít hoặc pha nhiều sợi polyester tuy rất mỏng nhưng lại bí như lớp nilon khi độ ẩm không khí tăng cao. Ngược lại, những bề mặt dệt thưa như vải đũi, linen pha, cotton xốp hoặc áo dệt mắt lưới crochet tạo hàng nghìn khe hở nhỏ cho không khí đối lưu tự nhiên. Mẹo thử rất đơn giản khi chọn đồ: giơ vạt áo trước nguồn sáng—nếu thấy ánh sáng lọt nhẹ qua cấu trúc dệt, chiếc áo đó sẽ thoát nhiệt tốt hơn hẳn giữa trưa.\n\n## Vải dệt thưa, crochet và cotton khô thoáng cho buổi trưa 33°C\n\nThay vì áo thun ôm sát lưng dễ hằn vệt mồ hôi, áo sơ mi dệt móc crochet hoặc áo thun boxy chất cotton khô ráo mặc ngoài áo ba lỗ mỏng tạo ra khoảng không khí đệm ngăn áo dính bết vào da. Khi đi bộ hoặc chạy xe, gió lùa qua lớp vải dệt thưa làm hơi ẩm bay hơi nhanh hơn nhiều. Kết hợp cùng quần short kaki chất liệu nhẹ hoặc giày vải lanh thoáng khí, bạn giữ được vẻ ngoài chỉn chu mà không hề nặng nề.\n\n## Bảng màu sáng và phom ống rộng tạo \"ống thông gió\" tự nhiên\n\nQuần áo ôm sát khóa chặt hơi nóng sát cơ thể, còn màu đen tuyền hấp thụ bức xạ nắng gắt ngoài trời rất nhanh. Vào những ngày nắng cao điểm, hãy ưu tiên phom rộng vừa phải (relaxed fit) để mỗi bước chân tạo ra luồng khí lưu thông dọc ống quần và tay áo. Các gam màu sáng hoặc bạc màu nhẹ như kem ngà, trắng, xanh rêu nhạt và ghi xám không chỉ phản xạ nhiệt tốt hơn mà còn trông dịu mắt hẳn dưới ánh nắng gắt.\n\n## Bài toán 32°C ngoài trời – 20°C phòng điều hòa\n\nVới nhân viên văn phòng hoặc người hay ngồi làm việc lâu tại quán cà phê, mặc áo sát nách hay đầm hai dây suốt ngày dễ khiến vai gáy bị lạnh khi ngồi dưới cửa gió điều hòa. Giải pháp gọn nhẹ nhất là chọn một lớp váy hoặc áo bên trong thật thoáng cho lúc di chuyển ngoài phố, kèm theo một chiếc cardigan dệt kim mỏng hoặc sơ mi cộc tay rộng có thể khoác hờ ngay khi bước vào phòng lạnh.\n\n## Layer hai lớp siêu nhẹ không ngại nắng hay mưa bất chợt\n\nLayering trong khí hậu nhiệt đới thực chất là nghệ thuật chọn lớp ngoài thật nhẹ để cởi ra cuộn gọn vào túi vải mà không nhăn nhúm. Một chiếc áo thun trắng thoáng khí mặc trong sơ mi cộc tay mở cúc phối quần short tối màu và túi đeo vai cotton là công thức cực kỳ thực tế: che nắng nhẹ trên đường đi làm, tháo lớp ngoài khi vào quán đông người và sẵn sàng cho mọi hoạt động tới tối.\n\n## Khám phá chọn lọc mát nhẹ trong BST Xuân Hè 2026\n\nToàn bộ các thiết kế áo thun thoáng nhẹ, đầm ngắn mùa hè, quần short kaki rêu và áo sơ mi phom rộng trong bài viết đều nằm tại [BST Xuân Hè 2026](/bo-suu-tap/xuan-he-2026)—bộ sưu tập ưu tiên bề mặt cotton khô thoáng, màu sắc dịu nắng và độ linh hoạt cho tiết trời nóng ẩm.\n\n## Nguồn tham khảo\n\n- [Put This On — Five Suggestions on How to Dress for a Heatwave](https://putthison.com/five-suggestions-on-how-to-dress-for-a-heatwave/)\n- [Put This On — A Guide to Spring and Summer Trousers](https://putthison.com/a-guide-to-spring-and-summer-trousers/)\n- [Die, Workwear! — Light Warm-Weather Fabrics and Leisure Silhouettes](https://dieworkwear.com/2025/06/03/excited-to-wear-this-spring-6/)",
      en: "Dressing well in Vietnam's warm humidity means dressing for two opposite climates in a single afternoon: blistering 33°C scooter commutes followed by five hours under 20°C office air conditioning. As menswear writers at Put This On and Die, Workwear! regularly point out, staying cool depends less on wearing tiny clothes than on **open weaves, moisture evaporation, and space between fabric and skin**.\n\n## Why weave and moisture wicking matter more than thinness\n\nA thin, tightly woven polyester blend clings the moment humidity spikes because air cannot pass through. Open-weave textiles—linen blends, puckered cotton, breathable jersey, and crochet-knit shirts—hold microscopic gaps that circulate air across your torso. Try holding fabric up toward daylight: if soft light filters cleanly through the weave, it will breathe far better at noon.\n\n## Open weaves, crochet shirts, and airy cotton for midday heat\n\nInstead of a snug tee that traps dampness against your back, layer an open crochet-knit shirt over a crisp tank top or reach for dry-hand boxy cotton. That tiny air pocket keeps fabric off your skin so breeze evaporates moisture naturally. Pair with lightweight khaki shorts and breathable canvas-linen sneakers for clean hot-weather structure.\n\n## Light hues and roomy cuts create natural airflow\n\nSkin-tight cuts lock heat against the body, while solid black absorbs midday sun fast. Slightly looser silhouettes create a subtle chimney effect that pumps air through sleeves and trouser legs as you walk. Cream, off-white, washed olive, and pale grey reflect sunlight and stay calmer to look at under bright afternoon glare.\n\n## Solving the 32°C street-to-20°C office contrast\n\nSleeveless dresses and airy tanks feel liberating outdoors yet quickly turn chilly beneath office vents. Keep a fine-knit cardigan or relaxed short-sleeve button-up folded inside your bag so you stay cool walking to lunch and comfortable through long afternoon meetings.\n\n## Featherweight two-layer outfits built for sudden weather shifts\n\nTropical layering works when the outer layer folds into a shoulder tote without creasing. Wearing a clean white cotton tee beneath an unbuttoned short-sleeve shirt and dark shorts shields shoulders on midday rides while shedding warmth effortlessly indoors.\n\n## Explore warm-weather picks in Spring Summer 2026\n\nEvery breezy knit, sun-faded polo, lightweight dress, and relaxed khaki short featured below belongs to our [Spring Summer 2026 collection](/bo-suu-tap/xuan-he-2026), edited specifically for hot, humid days.\n\n## Sources\n\n- [Put This On — Five Suggestions on How to Dress for a Heatwave](https://putthison.com/five-suggestions-on-how-to-dress-for-a-heatwave/)\n- [Put This On — A Guide to Spring and Summer Trousers](https://putthison.com/a-guide-to-spring-and-summer-trousers/)\n- [Die, Workwear! — Light Warm-Weather Fabrics and Leisure Silhouettes](https://dieworkwear.com/2025/06/03/excited-to-wear-this-spring-6/)",
      ja: "ベトナムの暑い季節や湿度の高い季節におしゃれを楽しむ難しさは、昼12時の33℃の屋外と、午後ずっと20〜22℃に保たれた冷房室という2つの極端な環境を行き来することにあります。Put This OnやDie, Workwear!の特集でも指摘されている通り、涼しさの鍵は肌を多く見せることではなく、**生地の織り方と肌との間に生まれる空気層**にあります。\n\n## 薄さよりも「織り目と吸湿発散性」が涼しさを決める\n\n目が詰まりすぎたコットンやポリエステル混紡は、薄手でも湿度が上がると肌に張り付いて蒸れやすくなります。反対にリネン混、凹凸のあるコットン、透かし編みのクロシェニットなどは無数の隙間から熱と湿気を自然に逃がしてくれます。服を光にかざしてほんのり光が透ける織り方なら、真昼の通気性は格段に良くなります。\n\n## 33℃の昼に効くクロシェ編みとドライコットン\n\n背中に汗が張り付きやすいフィット系Tシャツの代わりに、薄手のタンクトップの上にオープンウェーブのクロシェシャツやドライタッチなボクシーTシャツを重ねましょう。肌と服の間に空気のクッションができることで風が抜けて汗が素早く乾きます。軽量のチノショーツやリネンスニーカーを合わせれば見た目も爽やかです。\n\n## 淡いトーンとゆとりのある形が自然な風通しを生む\n\nタイトなシルエットは熱を閉じ込め、真っ黒な生地は直射日光を吸収しやすくなります。ややゆとりのあるリラックスフィットを選ぶと、歩くたびに袖や裾から空気が循環します。アイボリー、ホワイト、淡いセージグリーン、ライトグレーなどの明るい色は熱を反射し、強い日差しの下でも涼しげな印象を保ちます。\n\n## 屋外32℃とオフィス20℃の温度差を乗り切る\n\nノースリーブのワンピースや涼しいトップスは屋外では快適でも、冷房の吹き出し口の下ではすぐに肩先が冷えてしまいます。薄手のニットカーディガンやゆったりした半袖シャツをバッグに忍ばせておけば、外では涼しく、室内では冷えを防いで快適に過ごせます。\n\n## 突然の天候変化にも対応する超軽量2レイヤー\n\n熱帯気候のレイヤリングは「脱いで丸めてもシワになりにくい軽い羽織り」を選ぶのがコツです。白のコットンTシャツに開襟シャツを羽織ってダークトーンのショーツを合わせれば、移動中は日差し除けになり、室内では前を開けたり脱いだりして軽やかに温度調整できます。\n\n## 2026年春夏コレクションで軽やかな一着を探す\n\nこの記事で取り上げた透かし編みシャツ、サンフェードポロ、軽やかなサマードレス、リラックスショーツはすべて[2026年春夏コレクション](/bo-suu-tap/xuan-he-2026)でご覧いただけます。\n\n## 参考リンク\n\n- [Put This On — Five Suggestions on How to Dress for a Heatwave](https://putthison.com/five-suggestions-on-how-to-dress-for-a-heatwave/)\n- [Put This On — A Guide to Spring and Summer Trousers](https://putthison.com/a-guide-to-spring-and-summer-trousers/)\n- [Die, Workwear! — Light Warm-Weather Fabrics and Leisure Silhouettes](https://dieworkwear.com/2025/06/03/excited-to-wear-this-spring-6/)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Dệt thưa biết thở: Áo Crochet + Short Kaki sáng",
          en: "Open-Weave Breathability: Crochet Shirt & Khaki Shorts",
          ja: "風を通す透かし編み：クロシェシャツ＋ライトチノショーツ",
        },
        productIds: [409, 4102, 4097, 2184],
        stylingNote: {
          vi: "Sơ mi dệt thưa crochet mặc ngoài tank top cùng short kaki xám trắng và giày vải lanh rêu cực thoáng ngày nắng.",
          en: "Layer a cream crochet-knit shirt over a tank top with light khaki shorts and olive linen sneakers for peak airflow.",
          ja: "クリーム色のクロシェシャツをタンクトップに重ね、明るいチノショーツとオリーブのリネンスニーカーで涼しく仕上げたコーデ。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Màu sáng phản nhiệt: Polo Sun Faded + Short Rêu",
          en: "Light & Breezy: Sun-Faded Polo + Olive Shorts",
          ja: "太陽に映える淡色：サンフェードポロ＋オリーブショーツ",
        },
        productIds: [4107, 4098, 53],
        stylingNote: {
          vi: "Polo wash nhạt phối short rêu và sneaker da trắng giữ sự lịch sự nhưng vẫn nhẹ nhàng suốt buổi trưa.",
          en: "A sun-faded polo paired with olive commando shorts and crisp white court sneakers keeps warm afternoons composed.",
          ja: "柔らかな色落ちのポロシャツにオリーブショーツ、白レザースニーカーを合わせて、暑い午後も清潔感ある装いに。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Ngoài nắng – Trong máy lạnh: Đầm nhẹ + Cardigan mỏng",
          en: "Street-to-Office: Breezy Dress + Fine Cardigan",
          ja: "外は涼しく室内は暖かく：サマードレス＋薄手カーディガン",
        },
        productIds: [4094, 2608, 4139, 3081],
        stylingNote: {
          vi: "Đầm thoáng mùa hè đi kèm cardigan dệt kim mỏng khoác ngoài khi vào văn phòng, cùng túi nhỏ và giày trắng.",
          en: "Pair a light summer dress with a fine knit cardigan for chilly A/C, finished with a compact bag and white canvas flats.",
          ja: "風通しの良いワンピースに冷房対策の薄手カーディガン、小ぶりなバッグと白シューズを合わせたオンオフ両用スタイル。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Layer 2 lớp tháo mở nhanh cho ngày di chuyển nhiều",
          en: "Two-Layer Street Formula: Open Shirt + White Tee",
          ja: "すぐ脱ぎ着できる軽快2レイヤー：半袖シャツ＋白T",
        },
        productIds: [4108, 4101, 4116, 4149],
        stylingNote: {
          vi: "Sơ mi cộc tay mặc mở ngoài thun trắng boxy và short đen, dễ cởi cất gọn vào túi vải cotton đeo vai.",
          en: "An open short-sleeve shirt over a crisp white tee and black shorts sheds cleanly into a cotton shoulder bag.",
          ja: "白ボクシーTに前開きの半袖シャツと黒ショーツを合わせ、脱いだ羽織りはコットンショルダーバッグにすっきり収納。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "street-style-kieu-trung-hoc-gi-tu-oxfreak-chicerro",
    category: "phoi-do",
    categoryName: {
      vi: "Phối đồ",
      en: "Styling Guides",
      ja: "スタイリング",
    },
    title: {
      vi: "Street style kiểu Trung: học gì từ tinh thần phom dáng của OXFREAK và CHICERRO",
      en: "Chinese Street Style Decoded: What to Borrow from Labels Like OXFREAK and CHICERRO",
      ja: "中華ストリートに学ぶシルエット術：OXFREAKやCHICERROのバランス感覚",
    },
    dek: {
      vi: "Giải mã hai nhánh thẩm mỹ nổi bật của thời trang nam và unisex thế hệ Taobao—độ rũ phóng khoáng và cấu trúc cắt ngắn sắc nét—để ứng dụng khéo léo với tủ đồ Việt.",
      en: "Breaking down two signature Taobao-era menswear directions—fluid drape and crisp cropped tailoring—and how to recreate both with local Vietnamese labels.",
      ja: "Taobao発の注目ブランドに見られる「ゆったりとした落ち感」と「シャープなショート丈バランス」の2つの潮流を紐解き、ベトナムブランドで再現するコツを解説します。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-19",
    collectionSlug: null,
    coverImage: "/journal/street-style-kieu-trung-hoc-gi-tu-oxfreak-chicerro-v2.jpg",
    coverAlt: {
      vi: "Hai bạn trẻ Việt Nam phối áo thun boxy phom rộng, quần jeans ống đứng và túi đeo chéo chàm",
      en: "Two young Vietnamese models in boxy oversized tees, wide-leg washed indigo denim, and a cobalt crossbody bag",
      ja: "ボクシーなオーバーサイズTシャツ、ワイドウォッシュドデニム、コバルトブルーのクロスボディバッグを合わせた2人のモデル",
    },
    body: {
      vi: "Nếu hay lướt các lookbook thời trang nam châu Á vài năm gần đây, hẳn bạn không lạ gì những cái tên xuất phát từ hệ sinh thái Taobao như OXFREAK, CHICERRO, ROARINGWILD hay MASONPRINCE. Điểm thú vị của làn sóng này không nằm ở logo lớn hay màu sắc chói, mà ở cách họ kiểm soát phom dáng (silhouette) và bề mặt chất liệu để bộ đồ thường ngày trông có góc cạnh hơn hẳn.\n\n## Nhánh 1: độ rũ thư thái kiểu OXFREAK\n\nTinh thần đặc trưng của OXFREAK là sự giao thoa giữa nét cổ điển trầm tĩnh (\"old money\" hiện đại) và streetwear đường phố. Thay vì mặc áo ôm và quần slim-fit, công thức ở đây ưu tiên áo thun boxy thả vai nhẹ đi cùng quần denim hoặc quần tây ống rộng có độ rơi tự nhiên phủ nhẹ lên thân giày. Khi ống quần đủ rộng và mềm, mỗi bước đi tạo ra độ chuyển động rất thoáng, kết hợp cùng giày đế dày vừa phải và túi đeo chéo nhỏ gọn là ra đúng chất đường phố Thượng Hải hay Thành Đô.\n\n## Nhánh 2: cấu trúc cắt ngắn gọn gàng kiểu CHICERRO\n\nNếu OXFREAK nghiêng về độ rũ dài, CHICERRO lại gây chú ý nhờ cảm hứng may đo lai trẻ trung: áo khoác dáng crop hoặc bomber ngắn chạm hông, lớp áo giả hai tầng ở cổ hoặc gấu áo, phối cùng quần ống rộng tối màu. Hiệu ứng của áo ngắn – quần dài giúp kéo chân dài ra đáng kể, đặc biệt hợp với vóc dáng nam giới Việt Nam có chiều cao trung bình khoảng 1m68–1m75 muốn mặc đồ rộng mà không bị \"nuốt\" người.\n\n## Cách xử lý tỉ lệ để không bị luộm thuộm\n\nSai lầm dễ gặp khi thử street style kiểu Trung là chọn cả áo lẫn quần đều quá dài và quá rộng cùng lúc. Quy tắc cân bằng rất đơn giản: nếu quần đã rộng (wide-leg hoặc cargo), áo ngoài nên dừng ở ngang hông (crop bomber hoặc jacket boxy) hoặc sơ vin gọn lớp áo trong để lộ điểm phân chia cơ thể rõ ràng. Ngược lại, nếu mặc áo khoác dài tay form suông rộng, hãy giữ màu sắc đồng bộ từ quần xuống giày để tạo đường thẳng liền mạch, giúp vóc dáng trông cao và gọn hơn.\n\n## Chất liệu và chi tiết công năng làm điểm nhấn\n\nMột điểm chung khác của các thương hiệu như ROARINGWILD hay dòng đồ ứng dụng của local brand Việt là khả năng chơi bề mặt vải: denim wash bạc nhẹ, flannel pha denim, túi hộp ẩn hoặc đường xếp ly ở khuỷu tay áo bomber. Nhờ những chi tiết kết cấu này, bạn hoàn toàn có thể mặc cả cây đen, chàm và xám mà bộ đồ vẫn giàu chiều sâu khi nhìn trực tiếp. Phụ kiện cũng nên đi theo hướng thực dụng—một chiếc túi đeo chéo tactical hoặc mũ lưỡi trai đen trơn đủ giữ điểm nhấn mà không làm bộ đồ bị rối.\n\n## Bảng màu bão hòa thấp tạo vẻ điềm đạm\n\nThay vì dùng màu neon hay tương phản gắt, street style kiểu Trung thế hệ mới chuộng các tông bão hòa thấp: đen than, xanh chàm bạc, xám bê tông, nâu đất và kem ngà. Những gam màu này rất ăn nhập với ánh sáng ngoài trời và nền kiến trúc đô thị Việt Nam, đồng thời cho phép bạn phối lại từng món áo khoác hay quần cargo với tủ đồ công sở thường ngày mà không bị lệch tông.\n\n## Ứng dụng ngay bằng local brand Việt Nam\n\nBạn không nhất thiết phải chờ đặt hàng quốc tế 2–3 tuần mới mặc được tinh thần này. Ngay trong danh mục các thương hiệu Việt trên FaSearch như Davies, Teelab, SWE hay NOWSAIGON đã có đầy đủ áo thun boxy dày dặn, áo khoác bomber cắt ngắn, flannel pha denim và quần jeans ống rộng với mức giá dễ tiếp cận hơn và giao nhận trong nước nhanh gọn.",
      en: "Anyone scrolling through contemporary Asian menswear lookbooks has likely crossed paths with Taobao-born labels such as OXFREAK, CHICERRO, ROARINGWILD, or MASONPRINCE. What sets this wave apart is rarely loud branding; it is disciplined control over silhouette, fabric weight, and proportion that turns ordinary basics into sharp street uniforms.\n\n## Direction 1: Fluid, relaxed drape inspired by OXFREAK\n\nOXFREAK blends quiet, relaxed sophistication with street volume. Instead of slim-fit tees and tapered jeans, the formula relies on drop-shoulder boxy tops flowing into wide-leg denim that breaks softly over chunky sneakers. The extra legroom creates natural movement while a compact tactical sling keeps daily essentials close without breaking the vertical line.\n\n## Direction 2: Cropped structure inspired by CHICERRO\n\nWhere OXFREAK leans fluid, CHICERRO sharpens the frame with hybrid tailoring: hip-length cropped bombers, subtle layered necklines, and clean wide trousers in dark tones. Pairing a shorter jacket with full-length wide black denim lifts the waistline visually—an especially flattering proportion trick for men around 1m68 to 1m75 who want relaxed volume without looking swamped.\n\n## Balancing volume without losing shape\n\nThe most common pitfall when adopting oversized Asian streetwear is pairing a long, baggy jacket with overly puddled trousers. Keep one clear anchor: if your jeans or cargos are wide, choose a cropped or boxy-hem outer layer so your body ratio stays legible. If your outer shirt runs longer, keep trousers and shoes within the same tonal family to preserve a clean vertical line.\n\n## Texture as the quiet centerpiece\n\nAcross labels like ROARINGWILD and contemporary street labels alike, surface texture replaces flashy graphics—washed denim, flannel-denim hybrids, hidden cargo pockets, and pleated bomber sleeves. Functional extras like a matte tactical sling or a plain black cap add subtle utility without cluttering the outfit.\n\n## Low-saturation palettes for composed daily wear\n\nRather than neon accents, this aesthetic favors muted charcoal, faded indigo, concrete grey, earth brown, and warm cream. Those calm tones photograph effortlessly in Vietnamese urban daylight and mix back into weekday smart-casual staples with ease.\n\n## Recreate the look with Vietnamese local labels\n\nYou do not need two-week cross-border pre-orders to capture this silhouette. Vietnamese labels already inside FaSearch—Davies, Teelab, SWE, and NOWSAIGON—offer heavyweight boxy tees, cropped bombers, hybrid flannel jackets, and wide-leg denim cut for local sizing and fast domestic delivery.",
      ja: "近年アジアのメンズファッションのルックブックを見ていると、OXFREAK、CHICERRO、ROARINGWILD、MASONPRINCEといったTaobao発のブランドをよく目にします。このムーブメントの魅力は大きなロゴや派手な色使いではなく、シルエットと生地感の緻密なコントロールによって日常着をぐっと立体的に見せる点にあります。\n\n## 方向性1：OXFREAK風のしなやかなドレープ感\n\nOXFREAKの持ち味は、落ち着いた品格とストリートのボリューム感の融合です。細身のTシャツやスキニーではなく、肩を落としたボクシーTシャツに、スニーカーの甲へ自然にかかるワイドデニムを合わせます。脚周りにゆとりがあることで歩くたびに動きが生まれ、コンパクトなタクティカルバッグを斜め掛けすれば都会的なスタイルが完成します。\n\n## 方向性2：CHICERRO風のシャープなショート丈バランス\n\n柔らかな落ち感のOXFREAKに対し、CHICERROは腰位置のショート丈ボンバーやレイヤード風の襟元、ダークトーンのワイドパンツといったテーラード要素を取り入れています。丈の短いアウターとフルレングスの黒ワイドデニムの組み合わせは腰の位置を高く見せてくれるため、身長168〜175cm前後の方でもボリューム服に着られている感が出ません。\n\n## 野暮ったく見せないボリュームの整え方\n\nオーバーサイズに挑戦する際によくある失敗が、上下どちらも長くて太いアイテムを選んでしまうことです。ワイドデニムやカーゴパンツを履くなら、アウターは腰骨で止まるショート丈かボクシーシルエットにして重心を上に保ちましょう。逆に長めの羽織りを着る場合は、パンツと靴を同系色で繋いで縦のラインを強調します。\n\n## 無地でも映える素材感と機能ディテール\n\nROARINGWILDや現代的なローカルブランドに共通するのは、グラフィックよりも生地の表情で魅せる手法です。色落ちしたデニム、フランネルとデニムの切り替え、隠しカーゴポケット、肘にタックを入れたボンバーなど、質感の差があれば黒・インディゴ・グレーだけの配色でも奥行きが生まれます。\n\n## 低彩度パレットで落ち着いた街着に\n\nネオンカラーのような強いコントラストを避け、チャコール、フェードインディゴ、コンクリートグレー、アースブラウン、アイボリーといった低彩度のトーンでまとめるのが主流。街並みにも自然に馴染み、平日のスマートカジュアルとも組み合わせやすいのが魅力です。\n\n## ベトナムのローカルブランドで手軽に取り入れる\n\n海外配送を2〜3週間待たなくても、このシルエットは十分楽しめます。FaSearchで扱っているDavies、Teelab、SWE、NOWSAIGONといったベトナムブランドにも、肉厚なボクシーT、ショート丈ボンバー、ワイドデニムが揃っており、サイズ感も合いやすく国内配送で手軽に手に入ります。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Tinh thần OXFREAK: Boxy Tee + Wide Denim",
          en: "OXFREAK Mood: Boxy Tee + Wide Denim",
          ja: "OXFREAK風：ボクシーT＋ワイドデニム",
        },
        productIds: [4103, 494, 2046, 4150],
        stylingNote: {
          vi: "Áo thun đen boxy thả nhẹ trên quần denim ống rộng, đi cùng sneaker đế dày và túi đeo chéo tactical.",
          en: "A heavyweight black boxy tee over wide-leg denim, chunky sneakers, and a tactical shoulder bag nails fluid volume.",
          ja: "肉厚な黒ボクシーTにワイドデニム、厚底スニーカー、タクティカルバッグを合わせた抜け感のあるボリュームコーデ。",
        },
        afterSectionIndex: 0,
      },
      {
        title: {
          vi: "Tinh thần CHICERRO: Crop Bomber + Wide Black Jeans",
          en: "CHICERRO Mood: Crop Bomber + Wide Black Denim",
          ja: "CHICERRO風：ショートボンバー＋ワイド黒デニム",
        },
        productIds: [428, 2246, 842, 3112],
        stylingNote: {
          vi: "Áo dài tay raglan lót dưới crop bomber chạm hông và jeans đen rộng giúp tôn tỉ lệ chân rõ rệt.",
          en: "Layer a raglan long-sleeve under a cropped bomber and wide black jeans for sharp, leg-lengthening proportions.",
          ja: "ラグランロンTの上にショート丈ボンバーを重ね、黒のワイドデニムで脚長効果を際立たせたシルエット。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Lai công năng hiện đại: Flannel Denim + Cargo",
          en: "Utilitarian Hybrid: Flannel Denim + Cargo",
          ja: "機能的ハイブリッド：フランネルデニム＋カーゴ",
        },
        productIds: [2262, 2216, 65, 4152],
        stylingNote: {
          vi: "Áo khoác flannel pha denim phối quần cargo denim, sneaker retro và nón đen tạo chiều sâu chất liệu.",
          en: "Pair a flannel-denim hybrid jacket with denim cargos, retro runners, and a black cap for rich tonal texture.",
          ja: "フランネル×デニムの切り替えジャケットにデニムカーゴ、レトロランナー、黒キャップを合わせた奥行きのある素材使い。",
        },
        afterSectionIndex: 3,
      },
    ],
  },
  {
    slug: "ao-dai-va-trang-phuc-tet-hien-dai",
    category: "xu-huong-bo-suu-tap",
    categoryName: {
      vi: "Xu hướng & BST",
      en: "Trends & Collections",
      ja: "トレンド＆コレクション",
    },
    title: {
      vi: "Áo dài & trang phục Tết hiện đại: giữ nét truyền thống mà vẫn mặc đi chơi cả ngày",
      en: "Modern Ao Dai & Lunar New Year Dressing: Heritage Silhouettes Built for All-Day Wearing",
      ja: "モダンなアオザイ＆テトの装い：伝統の美しさと1日中動ける快適さを両立",
    },
    dek: {
      vi: "Từ áo dài cách tân, áo gấm đến set bà ba hiện đại trong BST Tết 2027—những lựa chọn giữ trọn không khí sum vầy mà vẫn nhẹ nhàng khi di chuyển từ sáng tới tối.",
      en: "From contemporary ao dai and brocade tops to modern ba ba sets in Lunar New Year 2027, heritage silhouettes built to stay comfortable from morning visits to evening strolls.",
      ja: "2027年テトコレクションから、モダンなアオザイ、錦織のトップス、現代風バーバセットアップまで、お正月の団欒から街歩きまで心地よく過ごせる装いをご提案。",
    },
    readingMinutes: 4,
    publishedAt: "2026-11-16",
    collectionSlug: "tet-2027",
    coverImage: "/journal/ao-dai-va-trang-phuc-tet-hien-dai.jpg",
    coverAlt: {
      vi: "Hai cô gái Việt Nam diện áo dài gấm kem thêu hoa và áo gấm đỏ rượu phối quần lụa rộng dạo sân vườn nắng mai đón Tết",
      en: "Two young Vietnamese women walking through a sunlit heritage courtyard in an ivory embroidered ao dai and a burgundy brocade top with flowing cream silk trousers",
      ja: "朝の陽が差し込む中庭を、刺繍入りアイボリーのアオザイとバーガンディの錦織トップス×クリーム色シルクパンツで歩く2人の女性",
    },
    body: {
      vi: "Mỗi dịp cận Tết, nhiều người thường chọn một bộ áo dài thật cầu kỳ cho buổi chụp ảnh sáng mùng Một, rồi đến trưa lại vội vàng thay ra vì chất vải cứng, cổ áo chật hoặc tà dài vướng víu khi đi chúc Tết nhiều nhà. Xu hướng trang phục Tết hiện đại những năm gần đây đi theo hướng thực tế hơn nhiều: giữ lại phom dáng, chất liệu và hồn cốt Á Đông, nhưng xử lý độ rộng, độ rũ và đường cắt để bạn mặc trọn một ngày dài vẫn thấy dễ chịu.\n\n## Mùng Một trang nhã với áo dài suông nhẹ\n\nThay vì dáng ôm sát eo gò bó suốt bữa cơm tất niên hay tiệc đầu năm, các thiết kế áo dài phom suông vừa với phần tà gọn đang được ưa chuộng hơn cả. Tà áo không quá dài giúp bước lên xuống xe hoặc dạo đường hoa nhẹ nhàng, trong khi chất liệu gấm mềm hay lụa pha giữ được độ đứng phom trang trọng khi đứng cạnh gia đình nhiều thế hệ. Khi đi cùng quần gấm ống suông cùng tông hoặc kem ngà, tổng thể vừa sáng ảnh ngoài trời vừa đủ thoải mái lúc ngồi tiếp khách tại nhà.\n\n## Áo gấm và quần gấm: linh hoạt cho mùng Hai, mùng Ba\n\nNếu bạn muốn không khí ngày xuân nhưng thích sự tách rời dễ xoay vòng sau Tết, áo gấm cổ cách tân đi cùng quần gấm ống suông là lựa chọn rất đáng cân nhắc. Mặt vải gấm bắt sáng dịu dưới nắng xuân tạo vẻ rạng rỡ tự nhiên mà không cần quá nhiều trang sức. Điểm cộng lớn nhất là tính ứng dụng sau kỳ nghỉ: chiếc áo gấm vẫn dễ dàng phối lại với quần jeans ống đứng hoặc chân váy trơn để đi tiệc nhẹ, đi làm đầu năm, không bị cất tủ chờ thêm một năm.\n\n## Set bà ba hiện đại cho buổi họp mặt bạn bè\n\nNét duyên của áo bà ba nằm ở sự mềm mại và phóng khoáng. Khi được tinh chỉnh lại phần cầu vai, đường chiết eo nhẹ và bảng màu tươi tắn, bộ bà ba trở thành trang phục dạo phố xuân cực kỳ ăn ảnh ở các quán cà phê sân vườn hay khu phố cổ. Chỉ cần thêm một chiếc túi xách phom nhỏ gọn và đôi giày búp bê hoặc sandal quai mảnh là đủ hoàn thiện nét duyên vừa thân quen vừa mới mẻ.\n\n## Đầm dài và áo khoác len mỏng cho tiệc tối khai xuân\n\nVới những buổi hẹn tối đầu năm hoặc tiết trời còn chút gió xuân se lạnh ở miền Bắc và cao nguyên, một chiếc đầm dài phom mềm kết hợp cùng cardigan dệt kim mỏng mang lại vẻ thanh lịch rất tự nhiên. Khoác nhẹ cardigan lên vai vào buổi tối giúp giữ ấm mà vẫn giữ được độ bay của dáng đầm khi di chuyển, đồng thời tạo lớp màu dịu mắt hơn so với việc mặc đầm sát nách đơn lẻ.\n\n## Mẹo chọn phụ kiện đi cùng đồ Tết\n\nTrang phục Tết vốn đã có điểm nhấn từ bề mặt vải gấm, đường nút thắt hay phom tà dài, nên túi xách và giày dép nên giữ ở mức tiết chế. Một chiếc túi quai ngắn màu trung tính hoặc điểm nơ nhỏ vừa đủ đựng điện thoại, bao lì xì và son phấn sẽ giúp đôi tay rảnh rang khi chúc Tết. Giày mũi tròn gót thấp hoặc slingback êm chân cũng là bạn đồng hành đáng tin cậy hơn giày cao gót mảnh nếu lịch trình trong ngày phải đi bộ nhiều.\n\n## Chọn cả tủ đồ Tết trong một điểm dừng\n\nToàn bộ các thiết kế áo dài, áo gấm, bộ bà ba và đầm dài du xuân trong bài viết đều góp mặt tại [BST Tết 2027](/bo-suu-tap/tet-2027). Chỉ cần chuẩn bị hai đến ba món có thể hoán đổi cùng chiếc quần gấm hoặc túi xách nhỏ, bạn đã sẵn sàng cho trọn vẹn lịch trình từ giao thừa đến hết tuần khai xuân.",
      en: "Every Lunar New Year, plenty of people pick an elaborate ao dai for a morning photo session only to change out of it by noon because stiff fabric, tight collars, or floor-sweeping hems get in the way of visiting relatives. Modern Tet dressing has shifted toward a more wearable rhythm: keeping traditional silhouettes, brocade textures, and festive warmth intact while refining ease and proportion for a full day on your feet.\n\n## First-day grace in a softly tailored ao dai\n\nInstead of heavily cinched bodices that feel restrictive over long family lunches, softly draped straight-cut ao dai silhouettes offer breathing room and elegance at once. Slightly trimmed hems move smoothly up stairs or through flower markets while woven brocade and silk-blend fabrics maintain ceremonial presence for multi-generational portraits. Paired with soft cream or tonal brocade trousers, the silhouette stays effortless indoors and out.\n\n## Brocade tops and trousers for days two and three\n\nIf you love heritage texture but want separates you can keep wearing after the holiday, pair a modern brocade top with matching straight brocade trousers. The subtle sheen catches spring daylight naturally without needing heavy jewelry, and after the holidays the top pairs effortlessly with everyday denim or tailored skirts instead of sitting idle for another year.\n\n## The contemporary ba ba set for friend gatherings\n\nThe charm of the southern ba ba silhouette lies in its relaxed grace. Updated with gentle shoulder shaping, clean seams, and fresh seasonal hues, a matched ba ba set looks effortless in sunlit courtyard cafes or heritage neighborhoods—just add a compact structured handbag and low-heeled sandals.\n\n## Evening spring dinners with a midi dress and soft cardigan\n\nFor evening New Year dinners or cooler northern spring breezes, pair a flowing long dress with a fine-knit cardigan. Draped lightly over the shoulders, the knit adds warmth without hiding the movement of the dress.\n\n## Keep holiday accessories light and practical\n\nBecause brocade weaves and traditional necklines already carry visual interest, keep shoes and bags clean. A petite top-handle or ribbon bag sized for your phone, red envelopes, and lip balm leaves your hands free during greetings, while comfortable low heels beat stilettos on long walking days.\n\n## Curate your holiday rotation in one place\n\nEvery ao dai, brocade separate, ba ba set, and long dress highlighted here is featured in our [Lunar New Year 2027 collection](/bo-suu-tap/tet-2027). With two or three interchangeable pieces anchored by brocade trousers and a small bag, you are set from New Year's Eve through the first week of spring.",
      ja: "テト（旧正月）が近づくと、元旦の朝の記念写真のために華やかなアオザイを選んだものの、生地が硬かったり襟元が窮屈だったり長い裾が邪魔になったりして、昼には着替えてしまう——そんな声をよく聞きます。近年のモダンテトスタイルはより実用的になり、伝統的なシルエットや錦織（ジャカード）の美しさを残しながら、ゆとりと落ち感を調整して1日中快適に過ごせる一着が主流になっています。\n\n## 元旦を上品に彩る、ゆったりストレートのアオザイ\n\nお正月の食事会や親戚回りで窮屈になりがちなウエストシェイプ型よりも、適度にゆとりを持たせたストレートラインのアオザイが人気です。少し短めの丈は乗り降りや花市場の散策を軽やかにし、柔らかな錦織やシルク混の生地は家族の記念写真にもふさわしい品格を保ちます。アイボリーや同系色のワイドパンツを合わせれば、屋外でも室内でも快適です。\n\n## 2日・3日目に活躍する錦織トップス＆パンツのセットアップ\n\nお正月らしさを楽しみつつ休暇明けも着回したいなら、モダンな襟元の錦織トップスとストレートパンツのセットアップがおすすめです。春の光を受けると生地が穏やかに輝き、過度なアクセサリーがなくても華やぎます。連休後はストレートデニムや無地スカートに合わせるだけでお出かけ着として活躍します。\n\n## 友人との集まりにぴったりな現代風バーバ（Bà Ba）セット\n\nベトナム南部の伝統着「バーバ」の魅力は、肩の力の抜けた優美さにあります。肩線やウエストのラインを現代的に整えたセットアップは、中庭のあるカフェや旧市街の散策で写真映えも抜群。小ぶりなハンドバッグと履きやすいフラットシューズを添えるだけで完成します。\n\n## 新春のディナーにはロングワンピース＋薄手カーディガン\n\n夜の食事会や北部・高原地帯の少し肌寒い春風には、柔らかなロングワンピースに細番手のニットカーディガンを合わせるのが自然です。肩に軽く羽織るだけで暖かさを保ちつつ、動くたびにワンピースの美しい揺れ感を引き立てます。\n\n## お正月コーデを引き立てる小物の選び方\n\n錦織の質感やチャイナボタンなど服自体に存在感があるため、バッグと靴は控えめなデザインが好バランスです。スマホとお年玉袋が入る小ぶりなリボン付きバッグやトップハンドルバッグを選べば両手が空いて動きやすく、足元も歩きやすいローヒールやラウンドトゥが安心です。\n\n## 1か所で揃うテトのワードローブ\n\nこの記事で紹介したアオザイ、錦織アイテム、バーバセット、ロングドレスはすべて[2027年テトコレクション](/bo-suu-tap/tet-2027)に収録されています。ボトムスやバッグと着回せる2〜3点を用意しておけば、大晦日から年始の挨拶回りまでスマートに過ごせます。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Mùng 1 chúc Tết gia đình (Áo dài hiện đại)",
          en: "Day 1 Family Visits (Modern Ao Dai)",
          ja: "元旦の家族挨拶（モダンアオザイ）",
        },
        productIds: [4123, 4128, 4139],
        stylingNote: {
          vi: "Áo dài Mộc Miên phối quần gấm Vân Chi và túi nhỏ điểm nơ tạo nét trang nhã, thoải mái suốt buổi sáng.",
          en: "The Moc Mien ao dai paired with Van Chi brocade trousers and a ribbon bag feels polished yet easy all morning.",
          ja: "モックミエン・アオザイにヴァンチーの錦織パンツとリボン付きミニバッグを合わせた、上品で動きやすい元旦スタイル。",
        },
        afterSectionIndex: 0,
      },
      {
        title: {
          vi: "Mùng 2 dạo phố xuân (Áo gấm & Quần gấm)",
          en: "Day 2 Spring Stroll (Brocade Separates)",
          ja: "2日目の街歩き（錦織トップス＆パンツ）",
        },
        productIds: [4117, 4128, 4135],
        stylingNote: {
          vi: "Áo gấm Thủy Tiên mặc cùng quần gấm ống suông và túi xách nhỏ gọn, dễ mặc lại cả sau dịp Tết.",
          en: "Combine the Thuy Tien brocade top with straight brocade pants and a compact bag for repeatable spring styling.",
          ja: "トゥイティエンの錦織トップスにストレートパンツと小ぶりなバッグを合わせた、休暇後も着回せる春スタイル。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Cà phê đầu năm cùng bạn bè (Set Bà Ba)",
          en: "New Year Coffee (Modern Ba Ba Set)",
          ja: "新年のカフェタイム（モダン・バーバセット）",
        },
        productIds: [4120, 4135],
        stylingNote: {
          vi: "Set áo và quần bà ba cách tân đi cùng túi xách nhỏ mang lại vẻ nhẹ nhàng, gần gũi khi đi chơi.",
          en: "A modern matched ba ba set with a neat handbag brings relaxed heritage charm to daytime meetups.",
          ja: "現代的に仕立てたバーバのセットアップにすっきりしたハンドバッグを添えた、親しみやすい新春コーデ。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Tiệc tối khai xuân (Đầm dài & Cardigan)",
          en: "Evening Gathering (Long Dress & Cardigan)",
          ja: "新春ディナー（ロングドレス＆カーディガン）",
        },
        productIds: [4130, 961, 4139],
        stylingNote: {
          vi: "Đầm dài Đỗ Quyên khoác ngoài cardigan dệt kim mềm cho buổi hẹn tối đầu năm ấm áp mà vẫn thướt tha.",
          en: "Layer a fine-knit cardigan over the Do Quyen long dress with a petite bag for breezy spring evenings.",
          ja: "ドークエンのロングドレスに柔らかなニットカーディガンを羽織り、暖かく優雅にまとめた夜のスタイル。",
        },
        afterSectionIndex: 3,
      },
    ],
  },
  {
    slug: "cach-giat-va-bao-quan-denim-len-va-da-troi-am",
    category: "phong-cach-song",
    categoryName: {
      vi: "Phong cách & Tủ đồ",
      en: "Style & Wardrobe",
      ja: "ライフスタイル",
    },
    title: {
      vi: "Cách giặt và bảo quản denim, đồ dệt kim và phụ kiện da trong thời tiết ẩm",
      en: "Garment Care in Humid Weather: Washing and Storing Denim, Knitwear, and Leather",
      ja: "湿気の多い季節の衣類ケア：デニム、ニット、レザーの正しい洗濯と保管法",
    },
    dek: {
      vi: "Tổng hợp kinh nghiệm giữ bền quần jeans, áo len cardigan và đồ da từ Heddels, Candiani và Put This On—chỉnh lại cho khí hậu nóng ẩm và mùa mưa Việt Nam.",
      en: "Denim, knitwear, and leather care rules from Heddels, Candiani, and Put This On adapted for tropical rain, humidity, and everyday home laundry.",
      ja: "HeddelsやCandiani、Put This Onの定番ケア知識を、熱帯の雨や高い湿度、日本の梅雨にも通じる日常のお手入れ法としてまとめました。",
    },
    readingMinutes: 6,
    publishedAt: "2026-11-14",
    collectionSlug: null,
    coverImage: "/journal/cach-giat-va-bao-quan-denim-len-va-da-troi-am.jpg",
    coverAlt: {
      vi: "Cô gái Việt Nam gấp gọn áo len màu yến mạch bên giá gỗ phơi quần jeans chàm trong phòng thoáng gió cùng túi tote da nâu bò",
      en: "Young Vietnamese woman folding an oatmeal ribbed knit sweater beside indigo denim air-drying on a wooden rack with a cognac leather tote bag",
      ja: "風通しの良い部屋で、インディゴデニムを掛けた木製ラックとコニャック色のレザートートの横でオートミール色のニットを畳む女性",
    },
    body: {
      vi: "Mua được một chiếc quần jeans đứng phom, một chiếc cardigan mịn hay một chiếc túi da đẹp mới là nửa chặng đường. Phần lớn quần áo hỏng dáng, bạc màu loang lổ hoặc lên mốc lại xảy ra ngay trong bước giặt giũ và cất tủ—đặc biệt ở Việt Nam nơi độ ẩm không khí thường xuyên ở mức cao và có những đợt mưa kéo dài. Khi áp dụng vài nguyên tắc chăm sóc đúng cách từ các chuyên trang vật liệu quốc tế như Heddels, Candiani Denim hay Put This On, tuổi thọ tủ đồ tăng lên rõ rệt mà chẳng cần dụng cụ đắt tiền.\n\n## Độ ẩm cao thay đổi quy tắc giữ đồ như thế nào\n\nNhiều mẹo chăm sóc quần áo từ châu Âu hay Bắc Mỹ khuyên bạn mặc jeans suốt nửa năm mới giặt, hoặc cất áo len trong hộp kín ngay cuối mùa. Ở vùng khí hậu nóng ẩm, mồ hôi, bụi đường và hơi ẩm tích tụ lại tạo điều kiện cho vi khuẩn làm mục sợi bông hoặc gây mốc mặt da nếu cất vào góc tủ bí khí. Do đó, nguyên tắc cốt lõi tại Việt Nam là **giặt nhẹ đúng lúc và luôn đảm bảo đồ khô ráo 100% trước khi đưa vào tủ**.\n\n## Denim: giặt nước lạnh, lộn trái và đừng bỏ qua bước vắt khăn\n\nTheo hướng dẫn từ Heddels và nhà dệt Candiani, dù là denim thô hay denim đã qua wash sẵn, mặt ngoài sợi nhuộm chàm rất nhạy với lực ma sát mạnh và nhiệt độ cao. Khi cần làm sạch sau khoảng 8–12 lần mặc hoặc ngay sau ngày dầm mưa bùn:\n\n- Lộn mặt trái quần ra ngoài và kéo kín khóa kéo trước khi ngâm hoặc giặt.\n- Dùng nước lạnh cùng một lượng nhỏ nước giặt dịu nhẹ không chứa chất tẩy làm sáng quang học.\n- Nếu giặt máy, chọn chế độ nhẹ (delicate) và giảm hoặc tắt hẳn vòng vắt tốc độ cao để tránh tạo vệt gãy trắng dọc thân quần.\n- Tuyệt đối không dùng máy sấy nhiệt cao; thay vào đó trải quần lên khăn tắm sạch tối màu, cuộn chặt rồi ấn nhẹ cho thấm bớt nước trước khi phơi thẳng ở nơi gió thoáng có mái che, tránh nắng trưa trực tiếp.\n\n## Đồ dệt kim: luôn gấp phẳng và tuyệt đối tránh móc treo\n\nÁo cardigan và sweater dệt kim dễ mất dáng nhất vì trọng lượng nước khi ướt và lực kéo của móc áo. Put This On nhấn mạnh hai điều gần như bất di bất dịch cho đồ len và cotton dệt kim: **không vắt xoắn khi giặt và không treo móc khi cất**. Khi giặt tay bằng nước mát, chỉ ấn nhẹ áo trong chậu nước xà phòng loãng, xả sạch không để vòi nước mạnh xối trực tiếp làm xù sợi, sau đó thấm nước bằng khăn khô và phơi nằm ngang trên mặt phẳng thoáng khí. Khi áo khô, gấp gọn xếp lên kệ thay vì treo móc nhựa mỏng để vai áo không bao giờ bị đội nhọn.\n\n## Giày và túi da: giữ khô thoáng trước khi dưỡng ẩm nhẹ\n\nChất liệu da thật và da lộn ví như làn da thứ hai—quá khô sẽ rạn nứt bề mặt, nhưng quá ẩm lại dễ nổ da và lên mốc trắng. Khi túi xách hoặc giày da dính mưa nhẹ, hãy lau khô bằng khăn mềm không xơ và để tự khô tự nhiên ở nhiệt độ phòng, tránh xa máy sấy tóc hay nắng gắt khiến da co cứng. Định kỳ vài tháng một lần, dùng khăn sạch thoa một lớp mỏng kem dưỡng da chuyên dụng (hoặc xịt chống thấm cho da lộn) lên khăn trước rồi mới tán đều lên bề mặt túi hoặc giày, chờ khô tự nhiên và đánh nhẹ lại để giữ độ mềm bóng.\n\n## Bốn món nhỏ trong tủ giúp chống mốc mùa nồm\n\n1. **Móc gỗ bản rộng hoặc kệ gấp:** giữ vai áo khoác đứng phom và không làm giãn sợi dệt kim.\n2. **Túi hút ẩm hoặc hộp chống ẩm đặt góc tủ:** giảm độ ẩm đọng lại phía sau ngăn kéo đồ denim và da.\n3. **Túi vải cotton bọc ngoài túi da khi ít dùng:** ngăn bụi bám nhưng vẫn cho không khí lưu thông thay vì bọc túi nilon kín.\n4. **Khoảng trống giữa các móc áo:** chừa một khe thoáng nhỏ giúp quần áo không ủ hơi lẫn nhau sau ngày nắng ẩm.\n\n## Nguồn tham khảo\n\n- [Heddels — How To Clean and Wash Raw Denim Jeans](https://www.heddels.com/2011/03/how-to-wash-and-clean-your-raw-denim-tips-instructions-video/)\n- [Candiani Denim — The Ultimate Denim Wash Guide](https://www.candianidenim.com/en/journal/the-ultimate-denim-wash-guide/344)\n- [Put This On — How to Wash a Sweater](https://putthison.com/how-to-wash-a-sweater-sweaters-dont-have-to-be/)\n- [Put This On — Conditioning Leather Goods](https://putthison.com/conditioning-leather-jackets-folks-who-have-read/)",
      en: "Buying sturdy denim, soft knitwear, or a structured leather bag is only half the story. Most stretched collars, faded streaks, and mildew spots happen inside the laundry room or a cramped wardrobe—especially in Vietnam's year-round humidity and sudden downpours. Adapting care guides from Heddels, Candiani Denim, and Put This On adds years to everyday staples without specialized gear.\n\n## How tropical humidity changes classic garment care rules\n\nDry-climate guides often suggest wearing raw jeans for six months without washing or sealing sweaters inside boxes right away. In warm, humid weather, trapped sweat weakens cotton fibers and stagnant closet air invites mold onto leather. Locally, two rules matter most: **wash gently whenever sweat builds up, and never store any garment until it is completely dry**.\n\n## Denim: cold washes, inside-out care, and shade drying\n\nWhether your jeans are rigid raw indigo or washed everyday denim, Heddels and Candiani both emphasize protecting exterior dye from harsh friction and heat:\n\n- Turn jeans completely inside out and fasten zippers or buttons before soaking.\n- Use cold water and a modest pour of mild liquid detergent without optical brighteners.\n- When machine washing, select a gentle cycle and skip or minimize high-speed spin so stiff creases do not crack into white streaks.\n- Skip tumble dryers altogether—press water out with a clean dark towel and air-dry vertically in breezy shade away from harsh midday sun.\n\n## Knitwear: hand soak gently, dry flat, and fold instead of hanging\n\nCardigans and knit sweaters lose shape for two predictable reasons: twisting while wet and hanging on narrow coat hangers. Put This On recommends gently swirling knits in cool water with mild soap, rinsing without direct forceful tap streams, pressing water out inside a dry towel, and drying completely flat. Once dry, always fold knitwear neatly onto shelves so hanger tips never stretch out the shoulders.\n\n## Leather bags and shoes: let moisture evaporate before conditioning\n\nSmooth leather dries and cracks without hydration, yet traps mildew if packed away damp. After light rain, blot drops with a clean lint-free cloth and let shoes or totes dry slowly at room temperature—never near hair dryers or direct sun. Every few months, apply a small amount of leather lotion onto a soft cotton cloth (never straight onto the leather), rub gently across stress zones, and buff lightly after absorption.\n\n## Four low-cost closet habits for rainy and humid months\n\n1. **Fold knits and use wide wooden hangers for jackets** so shoulders stay crisp.\n2. **Keep moisture-absorbing silica packs or closet dehumidifiers** near denim shelves and leather bags.\n3. **Store bags inside breathable cotton dust covers** rather than sealed plastic sleeves.\n4. **Leave breathing room between hangers** so worn garments air out cleanly overnight.\n\n## Sources\n\n- [Heddels — How To Clean and Wash Raw Denim Jeans](https://www.heddels.com/2011/03/how-to-wash-and-clean-your-raw-denim-tips-instructions-video/)\n- [Candiani Denim — The Ultimate Denim Wash Guide](https://www.candianidenim.com/en/journal/the-ultimate-denim-wash-guide/344)\n- [Put This On — How to Wash a Sweater](https://putthison.com/how-to-wash-a-sweater-sweaters-dont-have-to-be/)\n- [Put This On — Conditioning Leather Goods](https://putthison.com/conditioning-leather-jackets-folks-who-have-read/)",
      ja: "シルエットの良いジーンズや柔らかなカーディガン、上質なレザーバッグを手に入れても、それはまだ半分に過ぎません。型崩れや色ムラ、カビの多くは洗濯やクローゼット保管の段階で起きます。特に高温多湿で長雨の季節がある環境では、HeddelsやCandiani、Put This Onといった専門メディアの基本を少し調整するだけで、特別な道具なしに服の寿命を大きく延ばせます。\n\n## 高い湿度が衣類ケアの常識を変える\n\n欧米の乾燥した地域のガイドでは「生デニムは半年洗わない」「シーズンオフのニットは密閉箱にしまう」といった方法が紹介されます。しかし湿度の高い気候では、汗や街のホコリ、湿気が繊維を傷め、レザーに白カビを発生させる原因になります。大切なのは**汚れたら優しく洗うこと、そして100%乾ききってからしまうこと**の2点です。\n\n## デニム：冷水・裏返し・タオル脱水と陰干し\n\nリジッドデニムでもウォッシュ加工済みのジーンズでも、表面のインディゴ染料は強い摩擦と高温に弱いのが特徴です。8〜12回着用後や雨に濡れた後は次の手順でお手入れしましょう。\n\n- ジッパーやボタンを閉じ、裏返してから浸け置き・洗濯する。\n- 冷水と蛍光増白剤の入っていない中性洗剤を少量使う。\n- 洗濯機を使う場合はドライ・手洗いコースを選び、高速脱水は避けて白い折りジワ（アタリ）を防ぐ。\n- 乾燥機は厳禁。濃色の清潔なタオルで巻いて優しく水気を押し出し、直射日光を避けた風通しの良い日陰で吊り干しする。\n\n## ニット：ねじり絞り厳禁・平干し・ハンガーに掛けない\n\nカーディガンやセーターが伸びてしまう原因は「濡れた状態で絞ること」と「細いハンガーに掛けること」の2つです。ぬるま湯以下の水で優しく押し洗いし、強い水流を直接当てずにすすいだら、乾いたタオルに挟んで水気を取り、平干しネットで風通しよく乾かします。乾いた後は必ず畳んで棚に保管しましょう。\n\n## レザーバッグ・靴：しっかり乾かしてから薄く保湿\n\n本革やスエードは乾燥しすぎるとひび割れ、湿ったまましまうとカビが生えます。小雨に濡れたら毛羽立たない柔らかな布で水滴を拭き取り、ドライヤーや直射日光を避けて室温でゆっくり乾かします。数か月に一度、レザークリームを直接革に塗るのではなく清潔な布に少量取って全体に薄く伸ばし、馴染んでから軽く乾拭きするとしなやかなツヤが保てます。\n\n## 雨季・梅雨のクローゼットを守る4つの工夫\n\n1. **ニットは畳み、ジャケットは幅広の木製ハンガー**で肩のラインを守る。\n2. **除湿剤やシリカゲル**をデニム棚や革小物の近くに置く。\n3. **バッグはビニール袋ではなく通気性のあるコットン保存袋**に入れて保管する。\n4. **ハンガー同士の間隔を少し空け**、着用後の湿気がこもらないようにする。\n\n## 参考リンク\n\n- [Heddels — How To Clean and Wash Raw Denim Jeans](https://www.heddels.com/2011/03/how-to-wash-and-clean-your-raw-denim-tips-instructions-video/)\n- [Candiani Denim — The Ultimate Denim Wash Guide](https://www.candianidenim.com/en/journal/the-ultimate-denim-wash-guide/344)\n- [Put This On — How to Wash a Sweater](https://putthison.com/how-to-wash-a-sweater-sweaters-dont-have-to-be/)\n- [Put This On — Conditioning Leather Goods](https://putthison.com/conditioning-leather-jackets-folks-who-have-read/)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Denim bền dáng: Jeans & Jacket đáng chăm kỹ",
          en: "Well-Built Denim Worth Washing Gently",
          ja: "丁寧なケアで育てるデニムアイテム",
        },
        productIds: [4080, 2516, 811, 3091],
        stylingNote: {
          vi: "Giặt nước lạnh mặt trái và phơi nơi gió mát giúp quần jeans đứng phom và áo khoác denim giữ màu chàm đều đẹp.",
          en: "Cold inside-out washes and breezy shade drying preserve crisp indigo tone across jeans, jackets, and denim sneakers.",
          ja: "裏返しの冷水洗いと風通しの良い陰干しで、ジーンズやデニムジャケット、デニムスニーカーの美しい色合いを長持ちさせます。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Đồ dệt kim: Cardigan & Sweater nên gấp gọn",
          en: "Knitwear & Cardigans Made to Fold Flat",
          ja: "平干し・畳み保管が映えるニット＆カーディガン",
        },
        productIds: [2414, 961, 543, 797],
        stylingNote: {
          vi: "Các dáng sweater và cardigan dệt kim sẽ giữ nguyên đường vai mềm mại nếu phơi phẳng và gấp xếp lên kệ tủ.",
          en: "Flat drying and shelf folding keep ribbed sweaters and oversized knit cardigans free of stretched shoulder bumps.",
          ja: "平干しと棚への畳み収納を徹底することで、リブセーターやカーディガンの肩の伸びを防ぎます。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Giày và phụ kiện da: Dùng luân phiên & dưỡng nhẹ",
          en: "Leather Staples Worth Conditioning",
          ja: "ローテーションと保湿で保つレザー小物",
        },
        productIds: [3096, 2212, 4144, 705],
        stylingNote: {
          vi: "Giày da, túi tote và ví da giữ mặt da dẻo mịn bền màu khi được lau khô tự nhiên và cất trong túi vải thoáng.",
          en: "Leather sneakers, structured totes, and cardholders stay supple when dried at room temperature and stored in breathable cloth.",
          ja: "レザースニーカー、トートバッグ、カードケースは自然乾燥と通気性のある布袋での保管でしなやかさを保ちます。",
        },
        afterSectionIndex: 3,
      },
    ],
  },
  {
    slug: "phoi-do-nam-toi-gian-cong-thuc-3-mau",
    category: "phoi-do",
    categoryName: {
      vi: "Phối đồ",
      en: "Styling Guides",
      ja: "スタイリング",
    },
    title: {
      vi: "Phối đồ nam tối giản: công thức 3 màu để mặc nhanh vẫn có gu",
      en: "Minimalist Menswear: The 3-Color Formula for Effortless Daily Style",
      ja: "ミニマルなメンズコーデ：迷わず決まる「3色ルール」の基本",
    },
    dek: {
      vi: "Giới hạn mỗi bộ trang phục trong tối đa ba gam màu hài hòa giúp bạn loại bỏ cảm giác rối mắt và luôn giữ tổng thể sạch sẽ, có chủ đích.",
      en: "Capping each outfit at three complementary colors removes visual clutter and keeps everyday menswear sharp and intentional.",
      ja: "1つのコーディネートに使う色を最大3色に絞ることで、ごちゃつきをなくし、清潔感と統一感のある着こなしを毎朝素早く作れます。",
    },
    readingMinutes: 4,
    publishedAt: "2026-11-12",
    collectionSlug: null,
    coverImage: "/journal/phoi-do-nam-toi-gian-cong-thuc-3-mau.jpg",
    coverAlt: {
      vi: "Người mẫu nam Việt Nam diện áo sơ mi khoác chàm đậm trên áo thun kem và quần âu rộng bên tường kem nắng chiều",
      en: "Young Vietnamese man in dark indigo overshirt, cream tee, and charcoal trousers beside a sunlit cream wall",
      ja: "夕陽が差し込むクリーム色の壁際で、濃紺インディゴのオーバーシャツ、クリーム色Tシャツ、チャコールパンツを着用した男性モデル",
    },
    body: {
      vi: "Rất nhiều tủ đồ nam giới rơi vào cảnh thừa áo thun in hình nổi bật nhưng lại thiếu những món mặc lên thấy thuận mắt ngay. Khi một bộ đồ có quá nhiều màu sắc cạnh tranh nhau, người nhìn dễ bị phân tâm trước khi kịp chú ý đến phom dáng hay chất liệu. Công thức ba màu giải quyết triệt để vấn đề này bằng một khung quy tắc đủ chặt để không sai, nhưng vẫn đủ rộng để biến tấu hằng ngày.\n\n## Vì sao giới hạn ở con số ba\n\nMắt người tiếp nhận trang phục theo khối mảng trước rồi mới tới chi tiết. Khi bạn giữ tổng thể trong tối đa ba màu—thường gồm một màu nền, một màu phụ và một điểm nhấn nhỏ—tỉ lệ cơ thể hiện ra rõ ràng hơn hẳn. Người mặc trông cao ráo, gọn vai và có cảm giác chỉn chu ngay cả khi chỉ diện áo thun với quần dài.\n\n## Tỉ lệ 60 – 30 – 10 trong thực tế\n\nThay vì chia đều ba màu làm bộ đồ bị cắt khúc, hãy để một gam màu chiếm khoảng 60% diện tích (thường là quần và áo khoác hoặc giày cùng tông), 30% là lớp áo chính đối lập nhẹ để tạo độ sáng tối, và 10% còn lại nằm ở phụ kiện như nón, túi vải hoặc dây giày. Tỉ lệ này đặc biệt hữu ích vào những sáng bận rộn: bạn chỉ cần chọn trước màu quần, phần còn lại gần như tự khớp.\n\n## Bộ ba Kem – Đen – Xám cho ngày làm việc\n\nĐây là tổ hợp dễ mặc nhất cho hầu hết tông da. Quần jeans đen ống rộng đóng vai trò nền vững, đi cùng áo polo màu kem ấm để gương mặt sáng hơn thay vì màu trắng gắt. Đôi sneaker xám trung tính và chiếc túi tote vải tối màu giữ lại 10% sắc độ trầm, giúp tổng thể vừa trẻ trung vừa đủ điềm đạm trong môi trường công sở sáng tạo.\n\n## Bộ ba Xanh Chàm – Kem – Đen đầy sức sống\n\nNếu muốn bộ đồ mang tinh thần năng động hơn cho buổi gặp bạn bè hay đi học, hãy đưa sắc xanh chàm vào vị trí chủ đạo. Áo thun raglan phối navy và kem đi với quần jeans xanh chàm ống đứng tạo sự liên kết màu mượt mà từ trên xuống dưới. Đôi giày denim xanh nhạt và nón đen giúp bộ trang phục trông thống nhất mà không hề đơn điệu như mặc cả cây tối màu.\n\n## Bộ ba Nâu Đất – Kem – Xám nhạt cho chiều se mát\n\nNhững ngày trời dịu nắng hoặc ngồi làm việc trong không gian nhiều ánh đèn vàng, các gam màu độ bão hòa thấp tạo cảm giác rất thư thái. Áo sweater nâu đậm mặc cùng quần kaki màu kem mang lại độ tương phản êm mắt, kết thúc bằng đôi giày xám nhạt và nón kaki cùng họ màu ấm. Tổng thể không có bất kỳ chi tiết phô trương nào nhưng nhìn gần vẫn rất có gu.\n\n## Ba lỗi nhỏ cần tránh khi áp dụng\n\nThứ nhất là dùng hai sắc độ trắng hoặc đen lệch tông quá rõ cạnh nhau, chẳng hạn áo trắng tinh đi cùng quần kem ngả vàng mà không có lớp đệm ở giữa. Thứ hai là chọn phụ kiện có họa tiết quá rực phá vỡ nhịp màu đang êm. Cuối cùng, đừng quên chất liệu: cùng một công thức kem và đen, vải kaki dày kết hợp denim thô sẽ trông nam tính và có chiều sâu hơn hẳn vải thun mỏng rũ.",
      en: "Many men's closets are packed with loud graphic pieces yet still lack outfits that feel right the moment you put them on. When four or five colors compete across one look, visual noise steals attention away from cut and fabric. The three-color rule fixes that immediately with a framework tight enough to prevent clashes and flexible enough for daily wear.\n\n## Why three is the sweet spot\n\nThe eye reads silhouettes in broad color blocks before noticing details. Keeping an outfit within three hues—one anchor, one secondary neutral, and one subtle accent—lets clean proportions lead. Even a simple tee and trouser pairing looks taller, sharper, and noticeably more deliberate.\n\n## Putting the 60-30-10 balance to work\n\nRather than splitting three shades evenly, let one anchor color take roughly sixty percent of the look, thirty percent go to a contrasting top or bottom, and ten percent sit in small accessories like a cap, tote, or sneakers. On rushed mornings, pick your trousers first and the remaining two shades fall into place.\n\n## Cream, black, and grey for workdays\n\nThis trio flatters almost every skin tone. Wide-fit black denim grounds the outfit while a warm cream polo brightens the face without looking clinical. Mid-grey suede sneakers and a clean tote cover the final ten percent, balancing relaxed street proportions with weekday poise.\n\n## Indigo, cream, and black for off-duty energy\n\nWhen you want something fresher for weekend plans or campus days, move soft indigo to center stage. A navy-and-cream raglan boxy tee flows naturally into straight indigo jeans. Light-navy canvas sneakers and a black cap lock the palette together without feeling heavy.\n\n## Dark brown, cream, and soft grey for cooler afternoons\n\nLow-saturation earth tones shine in late-afternoon sun or warm cafe interiors. A dark brown crewneck sweater over cream khaki pants reads calm and tactile, finished with soft grey sneakers and a tonal cap. Nothing shouts, yet every layer feels considered.\n\n## Three small traps to skip\n\nAvoid placing stark optical white directly beside warm yellow-cream without a darker buffer. Keep bags and caps free of clashing neon graphics that break the quiet rhythm. Above all, let texture do the work—heavy twill, washed denim, and crisp cotton carry a three-color look far better than shiny synthetics.",
      ja: "派手なプリントTシャツばかり増えてしまい、いざという時に「すぐ決まる服がない」と感じるメンズクローゼットは多いものです。1つのコーディネートに4色も5色も混在すると視線が散り、シルエットや生地の良さが伝わりにくくなります。そこで役立つのが、失敗を防ぎながら毎日のアレンジも楽しめる「3色ルール」です。\n\n## なぜ「3色まで」がちょうど良いのか\n\n人の目はまず服の大きな色の塊を捉え、その後にディテールを見ます。全体を「ベースカラー1色＋サブカラー1色＋アクセント1色」の最大3色に抑えることで、体のラインやバランスがくっきりと際立ち、Tシャツとパンツだけの装いでも背が高く端正に見えます。\n\n## 実用しやすい「60：30：10」の黄金比\n\n3色を均等に割るのではなく、面積の約60%をベースカラー（パンツやアウターなど）、30%を明暗のコントラストをつけるメインのトップスやボトムス、残りの10%をキャップやトートバッグ、スニーカーなどの小物に配分します。忙しい朝でも、まずパンツの色を決めれば残りの2色が自然に決まります。\n\n## 仕事の日におすすめ：クリーム × ブラック × グレー\n\nどんな肌トーンにも馴染みやすい万能トリオです。黒のワイドデニムを土台に、真っ白よりも柔らかく顔映りの良いクリーム色のポロシャツを合わせ、グレースニーカーと落ち着いたトートバッグで10%の抜け感を添えます。\n\n## 休日の軽快さに：インディゴ × クリーム × ブラック\n\n友人との予定やキャンパススタイルにはインディゴを主役に。ネイビーとクリーム配色のラグランボクシーTシャツをストレートインディゴデニムに繋ぎ、ライトネイビーのスニーカーと黒キャップで統一感を出せば、重くならない爽やかな装いになります。\n\n## 涼しい午後に映える：ダークブラウン × クリーム × ライトグレー\n\n落ち着いた照明のカフェや柔らかな午後の日差しには低彩度のアースカラーがよく似合います。ダークブラウンのクルーネックニットにクリーム色のチノパンを合わせ、足元はライトグレーのスニーカーとトーンを揃えたキャップで穏やかにまとめます。\n\n## 気をつけたい3つのポイント\n\n1つ目は、真っ白と黄みの強いクリームを緩衝色なしで隣り合わせにしないこと。2つ目は、バッグや帽子に原色の派手なロゴを入れて全体の調和を崩さないこと。そして3つ目は生地の質感です。同じ黒×クリームでも、厚手のツイルやウォッシュドデニムを選べば奥行きのある大人っぽい印象になります。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Công thức 1: Kem – Đen – Xám (60-30-10)",
          en: "Formula 1: Cream, Black & Grey",
          ja: "ルール1：クリーム × ブラック × グレー",
        },
        productIds: [2407, 842, 3113, 2239],
        stylingNote: {
          vi: "Quần jeans đen ống rộng làm nền cho áo polo kem, chốt nhẹ bằng sneaker xám và túi tote gọn gàng.",
          en: "Wide black denim anchors a warm cream polo, finished with grey sneakers and an everyday tote.",
          ja: "黒ワイドデニムをベースにクリームポロを合わせ、グレースニーカーとトートバッグで仕上げた好バランス。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Công thức 2: Xanh Chàm – Kem – Đen",
          en: "Formula 2: Indigo, Cream & Black",
          ja: "ルール2：インディゴ × クリーム × ブラック",
        },
        productIds: [882, 4080, 3091, 4152],
        stylingNote: {
          vi: "Áo raglan navy-kem nối liền với jeans xanh đứng và giày vải denim, thêm nón đen tạo điểm nhấn gọn.",
          en: "A navy-cream raglan tee meets straight indigo denim, navy canvas sneakers, and a crisp black cap.",
          ja: "ネイビー×クリームのラグランTとストレートインディゴデニムに、デニムスニーカーと黒キャップで統一感を。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Công thức 3: Nâu Đất – Kem – Xám nhạt",
          en: "Formula 3: Dark Brown, Cream & Soft Grey",
          ja: "ルール3：ダークブラウン × クリーム × ライトグレー",
        },
        productIds: [2415, 865, 3107, 430],
        stylingNote: {
          vi: "Sweater nâu đậm kết hợp quần kaki kem và sneaker xám nhạt mang lại cảm giác trầm ấm, thư thái.",
          en: "Rich brown knitwear over cream khakis and light grey sneakers creates an easy, low-saturation finish.",
          ja: "深みのあるブラウンニットにクリームチノとライトグレースニーカーを合わせた、温もりのある低彩度コーデ。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "loi-ich-cua-viec-mac-do-hop-gu",
    category: "phong-cach-song",
    categoryName: {
      vi: "Phong cách & Tủ đồ",
      en: "Style & Wardrobe",
      ja: "ライフスタイル",
    },
    title: {
      vi: "Lợi ích của việc mặc đồ hợp gu: tự tin hơn, mua ít lại và tủ đồ gọn hẳn",
      en: "Why Dressing to Your Own Taste Pays Off: Confidence, Smarter Spending, and a Lighter Closet",
      ja: "自分に似合うスタイルを着るメリット：自信が増し、無駄買いが減り、クローゼットが整う",
    },
    dek: {
      vi: "Hiểu rõ mình hợp phom dáng và bảng màu nào không chỉ giúp bạn mặc đẹp mỗi ngày mà còn cắt hẳn những món mua theo cảm hứng rồi bỏ xó.",
      en: "Knowing which cuts and colors genuinely suit your daily routine elevates confidence while stopping impulse buys from cluttering your closet.",
      ja: "自分に合うシルエットと配色を知っておくと、毎日の満足度が上がるだけでなく、衝動買いによる死蔵アイテムをなくせます。",
    },
    readingMinutes: 4,
    publishedAt: "2026-11-08",
    collectionSlug: null,
    coverImage: "/journal/loi-ich-cua-viec-mac-do-hop-gu.jpg",
    coverAlt: {
      vi: "Chàng trai Việt Nam chọn áo len kem gấp gọn bên giá treo đồ tối giản tông chàm và trắng ngà",
      en: "Young Vietnamese man selecting a folded cream knit beside a minimalist wooden wardrobe rack",
      ja: "インディゴとアイボリーでまとめられたミニマルな木製ラックの横で、畳んだクリーム色ニットを手に取る男性",
    },
    body: {
      vi: "Ai cũng từng ít nhất một lần mua một chiếc áo rất bắt mắt trên màn hình, mặc thử đúng một buổi rồi treo tuốt vào góc tủ. Cảm giác gượng gạo khi kéo cổ áo, xắn tay áo liên tục suốt buổi hẹn không đến từ việc món đồ đó xấu, mà vì nó không thuộc về thói quen sống và tỉ lệ cơ thể của bạn. Khi bắt đầu mặc đồ hợp gu, mọi thứ thay đổi rất rõ rệt theo hướng nhẹ nhàng hơn.\n\n## Sự tự tin đến từ cảm giác không phải chỉnh sửa\n\nMặc hợp gu không có nghĩa là ăn vận cầu kỳ để gây chú ý. Ngược lại, dấu hiệu rõ nhất của một bộ đồ đúng gu là bạn quên mất mình đang mặc gì sau mười phút bước ra đường. Vai áo vừa vặn, chiều dài quần không quét gót khi đi xe máy, chất vải không bết mồ hôi vào buổi trưa—sự thoải mái vật lý đó chuyển thẳng thành dáng đi thẳng và tâm thế bình tĩnh khi trò chuyện với người đối diện. Bạn không còn phải để tâm chỉnh lại gấu áo mỗi lần đứng lên ngồi xuống, nên toàn bộ sự chú ý dành trọn cho công việc hoặc người ngồi đối diện.\n\n## Mua ít lại nhưng dùng được nhiều lần hơn\n\nPhần lớn tiền mua sắm bị lãng phí vào những món đồ lệch tông với phần còn lại của tủ quần áo. Một chiếc áo khoác họa tiết lạ mắt chỉ phối được với đúng một chiếc quần sẽ nhanh chóng nằm im sau vài tuần. Khi bạn xác định rõ khung màu yêu thích—chẳng hạn đen, kem, xanh chàm và xám—mỗi món mới bước vào tủ đều tự động ghép cặp được với bốn hoặc năm món có sẵn, giúp chi phí trên mỗi lần mặc giảm xuống đáng kể. Thay vì mua năm chiếc áo giá rẻ theo trend rồi bỏ, đầu tư vào hai chiếc áo vải dày dặn, đường may sạch sẽ thực chất tiết kiệm hơn nhiều sau một năm.\n\n## Xây dựng tủ đồ con nhộng cho người bận rộn\n\nKhái niệm tủ đồ con nhộng (capsule wardrobe) thực chất rất gần gũi với nhịp sống đô thị ở Việt Nam. Bạn chỉ cần một nền lõi gọn gồm hai chiếc áo thun phom boxy đen và trắng, một áo polo sáng màu, hai chiếc quần dáng thẳng màu kem và xanh denim, cộng thêm một lớp áo khoác flannel hoặc sweater mỏng. Từ bảy đến tám món cơ bản này, bạn đã xoay được hơn chục tổ hợp khác nhau cho cả tuần đi làm lẫn cuối tuần. Khi đi công tác hoặc du lịch ngắn ngày, việc xếp hành lý cũng gói gọn trong một chiếc balo nhỏ vì món nào cũng mặc chung được với nhau.\n\n## Học cách đọc phom dáng trước khi bấm mua\n\nTrước khi thêm món đồ mới vào giỏ, hãy tự hỏi ba câu ngắn: món này mặc đi đâu nhiều nhất trong tuần, nó ghép được với ít nhất ba món đang có trong tủ không, và chất liệu có hợp thời tiết nơi mình sống không. Nếu một chiếc áo flannel dáng boxy vừa khoác ngoài áo polo đi làm thứ Năm, vừa mặc cùng jeans xanh đi cà phê cuối tuần, đó chính là khoản đầu tư xứng đáng.\n\n## Tủ đồ gọn giúp đầu óc nhẹ hơn mỗi sáng\n\nMột ngăn tủ chỉ giữ lại những món bạn thực sự thích mặc sẽ giải phóng rất nhiều thời gian và năng lượng tinh thần. Không còn cảnh bới tung móc áo lúc gần trễ giờ làm, cũng không còn cảm giác áy náy trước những tag giá còn nguyên. Khi nhìn lại tủ đồ sau nửa năm theo thói quen này, bạn sẽ nhận ra mình mặc đi mặc lại những món yêu thích nhiều gấp đôi trước kia mà không hề thấy nhàm chán. Mặc hợp gu sau cùng là một cách sống gọn gàng, thực tế và tôn trọng chính nhịp sinh hoạt của bản thân.",
      en: "Almost everyone has bought a striking piece online, worn it once, and left it buried at the back of the wardrobe. Constantly tugging at a tight collar or adjusting sleeves through dinner rarely happens because the garment is poorly made—it happens because it fights your natural proportions and daily routine. Dressing to your genuine taste changes that equation quietly.\n\n## Confidence starts with forgetting what you are wearing\n\nPersonal style does not mean dressing loudly. The clearest sign an outfit works is stopping thinking about it ten minutes after leaving home. Shoulders that sit cleanly, trouser hems that clear scooter pegs, and cotton that breathes through humid afternoons translate directly into steadier posture and relaxed conversation. Because you are no longer fidgeting with cuffs or hems every time you stand up, your focus stays on the work or the people across the table.\n\n## Buy fewer pieces that earn more wears\n\nMost wardrobe waste comes from isolated statement buys that match nothing else you own. A loud jacket that pairs with only one pair of pants loses appeal within weeks. Once you commit to a clear home palette—such as black, cream, washed indigo, and grey—every new addition pairs smoothly with four or five existing staples, lowering your cost per wear naturally. Investing in two sturdy, well-finished tops beats impulse-buying five trend pieces every season.\n\n## A realistic urban capsule wardrobe\n\nBuilding a capsule closet in Vietnam requires no extreme minimalism. Start with a tight core: black and white boxy tees, a crisp polo, straight cream khakis, blue wide-fit denim, a versatile flannel overshirt, and a mid-weight grey crewneck. From roughly eight pieces, you unlock more than a dozen reliable outfits for office desks, rainy commutes, and weekend errands—and packing for a weekend trip fits easily in one carry-on.\n\n## Three quick checks before adding to cart\n\nBefore ordering anything new, ask where you will wear it most this month, whether it pairs with at least three items already hanging in your room, and whether the fabric suits local humidity. A boxy button-up flannel that layers over a white polo on Thursday and pairs with relaxed denim on Saturday pays for itself fast.\n\n## A lighter closet makes calmer mornings\n\nKeeping only clothes you genuinely enjoy wearing removes daily decision fatigue. There is no frantic digging through hangers before work and no guilt over unworn tags. Half a year in, you will notice yourself repeating favorite staples twice as often without ever feeling bored—practical self-respect built into every morning.",
      ja: "画面上で魅力的に見えて買ったのに、1度着たきりクローゼットの奥に眠っている服は誰にでもあるものです。外出中に何度も襟元や袖を直してしまうのは、服の品質が悪いからではなく、自分の体型バランスや生活リズムに合っていないからです。自分に本当に合う服を選び始めると、毎日の装いが驚くほど軽やかになります。\n\n## 自信は「着ていることを忘れる快適さ」から生まれる\n\n自分らしいスタイルとは、目立つ派手な服装のことではありません。本当にしっくりくる服のサインは、家を出た10分後には服装を気にしなくなることです。肩が自然に収まり、歩いても裾が引っかからず、蒸し暑い午後も快適でいられる服は、自然と姿勢や会話の落ち着きに表れます。\n\n## 買う数を減らして、1着あたりの着用回数を増やす\n\n出費がかさむ一番の原因は、手持ちの服と合わせにくい孤立したアイテムを増やしてしまうことです。黒・クリーム・インディゴ・グレーといった自分の軸となる配色を決めておけば、新しく買い足す服も手持ちの4〜5着と自然に合います。トレンド品を5着買うより、生地と縫製の良い2着を選ぶほうが1年単位で見るとずっと経済的です。\n\n## 忙しい毎日のための実用カプセルワードローブ\n\nカプセルワードローブに極端なミニマリズムは不要です。黒と白のボクシーTシャツ、端正なポロシャツ、クリーム色のチノパンとブルーデニム、羽織れるフランネルシャツ、そして中厚手のグレースウェット。この7〜8点があれば、仕事の日も週末も10通り以上の組み合わせが組め、短期旅行の荷造りも小さなリュックひとつで完結します。\n\n## カートに入れる前の3つのチェック\n\n新しい服を買う前に、「今月どんな場面で一番着るか」「手持ちの服と3パターン以上合わせられるか」「住んでいる地域の気候に合う素材か」を確認しましょう。木曜はポロシャツの上から羽織り、土曜はデニムと合わせられるフランネルジャケットなら、確実に元が取れます。\n\n## 整ったクローゼットが朝の余裕を生む\n\n本当にお気に入りの服だけを残したクローゼットは、毎朝の迷いとストレスを取り除いてくれます。タグが付いたままの服に罪悪感を覚えることもなくなり、半年後にはお気に入りの定番を飽きずに2倍以上着回している自分に気づくはずです。",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Bộ khung lõi mặc quanh năm (Capsule Core)",
          en: "Year-Round Capsule Core",
          ja: "通年使えるコア・カプセル",
        },
        productIds: [4103, 865, 3122],
        stylingNote: {
          vi: "Áo thun đen boxy phối kaki kem và sneaker đen trắng là bộ ba dễ mặc, ít lỗi mốt nhất trong tủ đồ.",
          en: "A heavyweight black boxy tee, cream khakis, and classic black-and-white sneakers form an unshakeable daily core.",
          ja: "肉厚な黒ボクシーT、クリームチノ、モノトーンスニーカーという、流行に左右されない究極の3点セット。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Một lớp khoác đa năng cho nhiều dịp",
          en: "One Overshirt, Multiple Occasions",
          ja: "オンオフ着回せる万能オーバーシャツ",
        },
        productIds: [2408, 2263, 841, 2426],
        stylingNote: {
          vi: "Áo polo trắng lót trong flannel boxy, phối jeans xanh rộng và túi tote denim dùng tốt cả tuần.",
          en: "Layer a boxy flannel jacket over a white polo with blue wide-fit jeans and a denim tote for work or weekends.",
          ja: "白ポロの上にボクシーなフランネルを重ね、ワイドブルーデニムとデニムトートを合わせた1週間活躍する組み合わせ。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Combo dệt kim & kaki cho ngày bận rộn",
          en: "Busy-Morning Knit & Khaki Combo",
          ja: "忙しい朝に頼れるニット＆チノ",
        },
        productIds: [2416, 458, 65],
        stylingNote: {
          vi: "Sweater xám trơn đi cùng quần kaki đứng và giày chạy êm giúp mặc nhanh trong năm phút vẫn gọn.",
          en: "A clean grey crewneck paired with regular khaki pants and cushioned runners gets you ready in five minutes flat.",
          ja: "無地のグレースウェットにストレートチノ、クッション性の高いランナーで、5分で決まる清潔感スタイル。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "tu-do-nu-toi-gian-quy-tac-mot-phan-ba",
    category: "hom-nay-mac-gi",
    categoryName: {
      vi: "Hôm nay mặc gì",
      en: "What to Wear Today",
      ja: "今日のコーデ",
    },
    title: {
      vi: "Tủ đồ nữ tối giản và quy tắc một phần ba: mặc ít món hơn nhưng gọn dáng hẳn",
      en: "A Smarter Women’s Capsule Wardrobe: Using the Rule of Thirds for Better Proportions",
      ja: "ウィメンズ・ミニマルワードローブと「3分の1ルール」：少ない服でスタイルアップ",
    },
    dek: {
      vi: "Cách chia tỉ lệ trang phục 1/3 – 2/3 được cộng đồng r/femalefashionadvice và The Guardian ưa chuộng, áp dụng ngay bằng đầm, cardigan và chân váy dễ xoay vòng.",
      en: "How the 1/3-to-2/3 proportion guideline championed by r/femalefashionadvice and The Guardian transforms simple capsule staples into taller, cleaner silhouettes.",
      ja: "r/femalefashionadviceやThe Guardianでも紹介される「1/3：2/3」の黄金比率を使って、手持ちのカーディガンやスカートをスタイル良く見せるコツを解説します。",
    },
    readingMinutes: 5,
    publishedAt: "2026-11-04",
    collectionSlug: null,
    coverImage: "/journal/tu-do-nu-toi-gian-quy-tac-mot-phan-ba.jpg",
    coverAlt: {
      vi: "Hai cô gái Việt Nam dạo phố dưới hàng cây xanh với công thức một phần ba gồm cardigan nâu đất quần kem và áo khoác denim lửng phối chân váy xếp ly",
      en: "Two young Vietnamese women on a sunlit boulevard demonstrating 1/3-to-2/3 proportions in a terracotta cropped cardigan with cream trousers and a cropped denim jacket over a navy midi skirt",
      ja: "並木道を歩く2人の女性。テラコッタのショートカーディガン×クリームパンツと、クロップドデニムジャケット×ネイビーのミディスカートで1/3：2/3バランスを実践",
    },
    body: {
      vi: "Nhiều lúc bạn mặc toàn món đồ màu trung tính hợp nhau nhưng soi gương vẫn thấy thiếu điểm nhấn, tổng thể hơi lùn hoặc nặng nề một cách khó gọi tên. Trên cộng đồng r/femalefashionadvice và chuyên mục thời trang của The Guardian, lời khuyên thường xuyên xuất hiện nhất để sửa cảm giác đó chỉ gói gọn trong ba chữ: **quy tắc một phần ba** (Rule of Thirds)—một mẹo chia tỉ lệ không tốn đồng nào nhưng đổi hẳn vóc dáng bộ đồ.\n\n## Vì sao chia đôi 50/50 dễ làm dáng bị ngắn lại\n\nNếu bạn chia chiều dài cơ thể (tính từ vai xuống chân) thành hai phần bằng nhau—chẳng hạn áo thun dài trùm qua hông đi với chân váy ngang gối hoặc quần ống rộng cạp vừa—mắt người nhìn bị khựng lại ngay giữa thân người, làm phần lưng trông dài ra và đôi chân ngắn đi. Quy tắc một phần ba tránh đường cắt 50/50 đó bằng cách đẩy điểm chuyển tiếp màu sắc hoặc chất liệu lên khoảng **1/3 trên – 2/3 dưới** hoặc **2/3 trên – 1/3 dưới**.\n\n## Công thức 1/3 trên – 2/3 dưới: kéo dài đôi chân tự nhiên\n\nĐây là cách dễ ứng dụng nhất cho vóc dáng phụ nữ Việt Nam khi đi làm hoặc dạo phố. Bạn chỉ cần ghép một chiếc áo hoặc cardigan dáng ngắn dừng ngay eo (1/3) với chân váy dài qua bắp chân hoặc quần ống suông cạp cao (2/3). Đường eo được nâng lên cao một cách tự nhiên mà không cần đi giày cao gót, giúp tổng thể thanh thoát và bước đi nhẹ nhàng cùng sneaker trắng hoặc giày bệt.\n\n## Mẹo sơ vin nhẹ và cạp cao cho ngày đi làm bận rộn\n\nKhông nhất thiết phải mua toàn áo croptop mới ra được tỉ lệ một phần ba. Với những chiếc sơ mi dáng vừa sẵn có trong tủ, thao tác sơ vin gọn hoặc cài vạt trước vào chân váy skort cạp cao ngay lập tức đẩy ranh giới thân trên lên đúng mốc 1/3. Thêm một chiếc túi đeo vai quai ngắn kẹp gọn dưới cánh tay, đường thị giác vẫn được giữ trên cao thay vì bị túi dây dài kéo trễ xuống ngang hông.\n\n## Đảo ngược tỉ lệ 2/3 trên – 1/3 dưới với blazer hoặc áo khoác dài\n\nNếu bạn thích mặc đồ rộng rãi phóng khoáng hơn, hãy đảo ngược lại tỉ lệ: khoác một chiếc blazer dáng thả dài qua hông (chiếm 2/3 chiều dài bộ đồ) bên ngoài lớp áo gọn và chân váy ngắn hoặc quần short (1/3 dưới). Độ dài dứt khoát của áo khoác tạo sự tương phản rất hiện đại với phần chân thoáng nhẹ, phù hợp cho cả những buổi hẹn cà phê cuối tuần lẫn ngày làm việc sáng tạo.\n\n## Xây dựng tủ đồ xoay vòng thực tế mà không gò bó số lượng\n\nMột điểm thú vị từ các cuộc thảo luận trên r/femalefashionadvice và Who What Wear là tủ đồ con nhộng (capsule wardrobe) không cần ép mình vào con số cứng nhắc như chỉ 20 hay 30 món hay chỉ toàn màu đen trắng. Chỉ cần giữ phần lõi xoay quanh ba đến bốn gam màu bạn thích mặc nhất—ví dụ kem ngà, đen, xanh denim và một sắc nhấn dịu như nâu đất hay xanh pastel—để chiếc áo khoác denim hôm nay khoác ngoài đầm dài, ngày mai lại ghép gọn với chân váy xếp ly hoặc skort đi làm.\n\n## Nguồn tham khảo\n\n- [The Guardian — The Rule of Thirds: A Beginner’s Guide to Transforming Your Look](https://www.theguardian.com/fashion/2025/jan/24/the-rule-of-thirds-a-beginners-guide-to-transforming-your-look)\n- [The Guardian — The Ultimate Capsule Wardrobe Edit](https://www.theguardian.com/lifeandstyle/article/2024/aug/24/the-ultimate-capsule-wardrobe-the-only-20-items-youll-ever-really-need)\n- [Who What Wear — Building a Capsule Wardrobe With Slow Trends](https://www.whowhatwear.com/fashion/2025-capsule-wardrobe)\n- [The Intentional Closet — Style Strategies 101: Rule of Thirds](https://jaimistewart.substack.com/p/style-strategies-101-rule-of-thirds)",
      en: "Ever put on perfectly matching neutrals and still felt in the mirror that the outfit looked boxy or cut your height short? Across r/femalefashionadvice and fashion columns in The Guardian, the fastest zero-cost fix is the **Rule of Thirds**—shifting where your outfit breaks visually so your proportions read longer, lighter, and more intentional.\n\n## Why a 50/50 split flattens everyday outfits\n\nWhen a mid-hip tee meets a mid-length skirt or lower-rise trousers, your silhouette divides squarely in half—visually elongating the torso while compressing leg length. Replacing that 50/50 divide with an asymmetric **1/3-to-2/3** or **2/3-to-1/3** balance draws the eye along a smoother vertical line.\n\n## The 1/3 top, 2/3 bottom ratio for instant leg length\n\nThis is the most forgiving everyday template. Pair a waist-skimming cropped knit cardigan (1/3) with a flowing high-rise midi skirt or wide trousers (2/3). Raising the waist break delivers an immediate leg-lengthening effect even in flat leather sneakers.\n\n## Tucks, skorts, and high-rise hems for brisk mornings\n\nYou do not need a closet full of cropped tops to hit one-third proportions. Tucking a standard button-down shirt neatly into a high-waisted skort lifts the horizon line in ten seconds, while a compact shoulder bag resting under your arm keeps visual weight higher than a long crossbody strap.\n\n## Flipping the ratio: 2/3 relaxed blazer over 1/3 hemlines\n\nPrefer looser menswear-inspired layers? Flip the ratio: throw an oversized black blazer covering roughly two-thirds of your frame over a clean lace baby tee and mini skirt (1/3). Leaving crisp sneakers on the floor keeps the silhouette sharp rather than stuffy.\n\n## Building a flexible women’s capsule without rigid rules\n\nAs readers on r/femalefashionadvice and Who What Wear frequently note, a smart capsule wardrobe does not require banning color or obsessing over an exact twenty-piece ceiling. Choose three or four calm tones you actually enjoy wearing—say cream, black, washed denim, and one soft accent—so yesterday's cropped denim jacket tops today's midi dress without extra effort.\n\n## Sources\n\n- [The Guardian — The Rule of Thirds: A Beginner’s Guide to Transforming Your Look](https://www.theguardian.com/fashion/2025/jan/24/the-rule-of-thirds-a-beginners-guide-to-transforming-your-look)\n- [The Guardian — The Ultimate Capsule Wardrobe Edit](https://www.theguardian.com/lifeandstyle/article/2024/aug/24/the-ultimate-capsule-wardrobe-the-only-20-items-youll-ever-really-need)\n- [Who What Wear — Building a Capsule Wardrobe With Slow Trends](https://www.whowhatwear.com/fashion/2025-capsule-wardrobe)\n- [The Intentional Closet — Style Strategies 101: Rule of Thirds](https://jaimistewart.substack.com/p/style-strategies-101-rule-of-thirds)",
      ja: "ニュートラルカラーで綺麗にまとめたはずなのに、鏡を見るとどこか重たく見えたり背が低く見えたりする——そんな時は配色の切り替え位置を見直すだけで印象が変わります。r/femalefashionadviceやThe Guardianのファッションコラムで定番として紹介されるのが**「3分の1ルール（Rule of Thirds）」**です。\n\n## 50：50の二等分がスタイルを短く見せる理由\n\n腰を覆う長さのTシャツに膝丈スカートやローライズパンツを合わせると、体の縦ラインがちょうど半分（50：50）に分断され、胴が長く脚が短く見えやすくなります。そこで切り替え位置をずらし、**上1/3・下2/3**または**上2/3・下1/3**の非対称バランスを作ります。\n\n## 上1/3・下2/3の比率で自然に脚長効果\n\n最も取り入れやすいのがこの比率です。ウエスト位置で止まるショート丈カーディガン（1/3）に、ハイウエストのミディスカートやワイドパンツ（2/3）を合わせます。ウエスト位置が高く見えるため、ヒールがなくてもフラットスニーカーのままで軽やかな縦ラインが生まれます。\n\n## 忙しい朝はタックイン＋ハイウエストスコートで\n\nクロップド丈のトップスを買い揃えなくても、手持ちのシャツをハイウエストのスコート（キュロットスカート）にインするだけで10秒で1/3バランスが完成します。さらに短いハンドルのショルダーバッグを脇の下に抱えると視線が上に集まります。\n\n## 比率を反転：上2/3のブレザー × 下1/3のミニ丈\n\nオーバーサイズのアウターを楽しみたい日は比率を反転させます。ヒップまで隠れるゆったりした黒ブレザー（2/3）を羽織り、インにはコンパクトなトップスとミニスカート（1/3）を合わせて軽さを出します。足元はクリーンなスニーカーで抜け感を添えましょう。\n\n## 枚数に縛られない実用的なウィメンズ・カプセル\n\n厳密に「20着以内」「モノトーン限定」と決め込む必要はありません。クリーム、ブラック、ウォッシュドデニムに柔らかな差し色を1色加えた3〜4色を軸にしておけば、昨日はロングワンピースに羽織ったクロップドデニムジャケットを、今日はスコートやプリーツスカートに自然と合わせられます。\n\n## 参考リンク\n\n- [The Guardian — The Rule of Thirds: A Beginner’s Guide to Transforming Your Look](https://www.theguardian.com/fashion/2025/jan/24/the-rule-of-thirds-a-beginners-guide-to-transforming-your-look)\n- [The Guardian — The Ultimate Capsule Wardrobe Edit](https://www.theguardian.com/lifeandstyle/article/2024/aug/24/the-ultimate-capsule-wardrobe-the-only-20-items-youll-ever-really-need)\n- [Who What Wear — Building a Capsule Wardrobe With Slow Trends](https://www.whowhatwear.com/fashion/2025-capsule-wardrobe)\n- [The Intentional Closet — Style Strategies 101: Rule of Thirds](https://jaimistewart.substack.com/p/style-strategies-101-rule-of-thirds)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Tỉ lệ 1/3 trên – 2/3 dưới: Cardigan lửng + Váy dài",
          en: "1/3 Top, 2/3 Bottom: Cropped Knit + Midi Skirt",
          ja: "上1/3・下2/3：ショートカーディガン＋ミディスカート",
        },
        productIds: [184, 2598, 4135, 272],
        stylingNote: {
          vi: "Cardigan dệt kim dáng gọn dừng ngang eo đi cùng chân váy dài cạp cao, túi nhỏ và sneaker nữ màu be giúp tôn dáng rõ rệt.",
          en: "A waist-skimming cardigan over a high-rise midi skirt, petite bag, and beige court sneakers lengthens your silhouette instantly.",
          ja: "ウエスト丈のカーディガンとハイウエストのミディスカートに、ミニバッグとベージュスニーカーを合わせた脚長バランス。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Đi làm gọn gàng: Sơ mi sơ vin + Váy quần (Skort)",
          en: "Crisp Tuck: Shirt + Tailored Skort",
          ja: "端正なタックイン：シャツ＋テーラードスコート",
        },
        productIds: [2617, 2625, 3098, 4139],
        stylingNote: {
          vi: "Sơ mi trắng sơ vin gọn vào skort cạp cao kết hợp Mary Jane kem và túi nơ nhỏ gọn cho ngày di chuyển linh hoạt.",
          en: "Tuck a clean white shirt into a tailored skort with cream Mary Janes and a compact ribbon shoulder bag.",
          ja: "白シャツをスコートにすっきりインし、クリーム色のメリージェーンとリボンバッグでまとめた軽快スタイル。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Đảo tỉ lệ 2/3 – 1/3: Blazer rộng + Váy ngắn",
          en: "2/3 Top, 1/3 Bottom: Relaxed Blazer + Mini Skirt",
          ja: "上2/3・下1/3：リラックスブレザー＋ミニスカート",
        },
        productIds: [2567, 4095, 1135, 54],
        stylingNote: {
          vi: "Blazer đen dáng rộng khoác ngoài baby tee ren và chân váy kem ngắn, chốt gọn bằng giày Samba thanh lịch.",
          en: "Pair a relaxed black blazer over a delicate baby tee, cream mini skirt, and sleek low-profile sneakers.",
          ja: "ゆったりした黒ブレザーにレースのベビーT、クリーム色のミニスカート、ロープロファイルスニーカーを合わせた都会的スタイル。",
        },
        afterSectionIndex: 3,
      },
      {
        title: {
          vi: "Xoay vòng đầm dài + Khoác denim lửng định hình eo",
          en: "Capsule Rotation: Long Dress + Cropped Denim Jacket",
          ja: "着回し例：ロングドレス＋クロップドデニムジャケット",
        },
        productIds: [4134, 2516, 4137],
        stylingNote: {
          vi: "Chiếc đầm dài trơn bỗng có điểm nhấn eo 1/3 ngay khi khoác thêm denim jacket cắt lửng và túi phồng nhẹ.",
          en: "Throw a cropped denim jacket over a sleek long dress to establish a sharp 1/3 waist break in seconds.",
          ja: "シンプルなロングドレスにショート丈デニムジャケットを羽織るだけで、ウエスト位置が引き上がりメリハリが生まれます。",
        },
        afterSectionIndex: 4,
      },
    ],
  },
  {
    slug: "phong-cach-city-boy-nhat-ban-va-minimal-han-quoc",
    category: "phong-cach-song",
    categoryName: {
      vi: "Phong cách & Tủ đồ",
      en: "Style & Wardrobe",
      ja: "ライフスタイル",
    },
    title: {
      vi: "City Boy Nhật Bản và Minimal Hàn Quốc: học cách phối tỉ lệ thoải mái cho vóc dáng Việt",
      en: "Japanese City Boy & Korean Minimalism: Borrowing Relaxed Proportions from Tokyo and Seoul",
      ja: "日本のシティボーイと韓国ミニマル：東京・ソウル流のリラックスバランスを日常に",
    },
    dek: {
      vi: "Từ tạp chí POPEYE của Akio Hasegawa đến thẩm mỹ tối giản đường phố Seoul—cách mượn tinh thần áo Oxford rộng, cardigan và quần ống suông sao cho vừa khí hậu lẫn ngân sách.",
      en: "From Akio Hasegawa’s POPEYE era to clean Seoul street tailoring—how to translate oversized Oxfords, soft knits, and wide chinos into breathable local looks.",
      ja: "長谷川昭雄氏の『POPEYE』スタイルからソウルの洗練されたミニマリズムまで、ゆったりしたオックスフォードシャツやニット、ワイドパンツを日常に取り入れるコツをご紹介します。",
    },
    readingMinutes: 5,
    publishedAt: "2026-10-30",
    collectionSlug: null,
    coverImage: "/journal/phong-cach-city-boy-nhat-ban-va-minimal-han-quoc-v2.jpg",
    coverAlt: {
      vi: "Bảng phối trang phục phong cách City Boy Nhật Bản và Minimal Hàn Quốc gồm sơ mi Oxford xanh nhạt, cardigan kem viền chàm, quần jeans đen ống rộng, túi tote denim và sneaker da lộn xám",
      en: "Editorial flatlay of Japanese City Boy and Korean Minimalist essentials: sky-blue Oxford shirt, cream navy-trimmed cardigan, wide black denim, denim tote bag, and grey suede sneakers",
      ja: "日本のシティボーイと韓国ミニマルの定番アイテム：スカイブルーのオックスフォードシャツ、ネイビーライン入りクリームカーディガン、黒ワイドデニム、デニムトート、グレースエードスニーカー",
    },
    body: {
      vi: "Nếu quan sát thời trang đường phố châu Á suốt một thập kỷ qua, hai trường phái có sức ảnh hưởng bền bỉ nhất với giới trẻ Việt Nam là **City Boy Nhật Bản** và **Minimalism Hàn Quốc**. Cả hai đều rời xa quần skinny bó sát và logo to bản, nhưng mỗi nơi lại tiếp cận phom rộng theo một nhịp rất khác: Tokyo phóng khoáng pha chút học đường Mỹ cổ điển, còn Seoul gọn gàng, sạch đường cắt và tiết chế chi tiết.\n\n## Từ trang tạp chí POPEYE đến tinh thần \"cái đẹp trong sự bình dị\"\n\nKhái niệm \"City Boy\" gắn liền với tạp chí Nhật Bản *POPEYE* (ra đời năm 1976) và bùng nổ thành ngôn ngữ phối đồ toàn cầu dưới bàn tay giám đốc thời trang Akio Hasegawa giai đoạn 2012–2018. Như các bài phân tích trên Highsnobiety và Sabukaru ghi nhận, tinh thần của Hasegawa không nằm ở những bộ cánh xa xỉ trên sàn diễn mà ở **\"vẻ đẹp trong những món đồ bình thường hằng ngày\"**: áo sơ mi Oxford sọc, quần kaki rộng, áo nỉ hoặc cardigan mềm, túi tote vải bố và giày chạy bộ da lộn cổ điển—mặc rộng rãi như vừa bước ra khỏi thư viện hay quán cà phê đầu phố.\n\n## Công thức City Boy Nhật Bản: Ivy cổ điển gặp quần ống rộng\n\nCốt lõi của City Boy là pha trộn phong cách học đường Mỹ (Ivy/Prep) với sự thả lỏng của streetwear. Thay vì mặc áo sơ mi ôm sát đóng thùng, hãy chọn sơ mi Oxford sọc xanh trắng phom hơi rộng, cài hoặc mở một cúc cổ trên áo thun trắng mỏng, rồi đi cùng quần kaki ống rộng màu kem. Đừng quên chiếc túi tote vải denim và đôi sneaker da lộn màu xám—đó là điểm cân bằng giúp tổng thể trông trẻ trung, thực tế thay vì quá nghiêm túc.\n\n## Phối lớp nhẹ giữa sơ mi Oxford, cardigan và túi vải đeo vai\n\nVào những ngày miền Bắc se mát hoặc khi ngồi văn phòng máy lạnh, thay áo khoác dày bằng một chiếc cardigan len cổ chữ V màu kem viền chàm khoác ngoài áo Oxford xanh nhạt. Kết hợp cùng quần jeans ống rộng màu chàm và mũ lưỡi trai đen trơn, bạn có ngay bộ đồ đậm chất *POPEYE* nhưng đủ thoáng mát để di chuyển bằng xe máy tại Việt Nam.\n\n## Minimal kiểu Seoul: tiết chế màu sắc nhưng sắc nét ở đường cắt\n\nNếu Tokyo chuộng nét ngẫu hứng nhiều lớp, đường phố Seoul (được Highsnobiety nhiều lần ghi nhận qua các mùa tuần lễ thời trang) lại thiên về cấu trúc sạch sẽ và bảng màu đơn sắc dịu mắt. Công thức tối giản kiểu Hàn ưu tiên áo khoác dáng lửng gọn gàng màu be hoặc xám, mặc cùng sơ mi trắng trơn và quần jeans đen ống đứng hoặc ống rộng vừa phải. Khi số lượng chi tiết được rút gọn tối đa, độ sạch của màu vải và đường gấu quần rơi gọn trên sneaker cổ thấp tự động tạo sức hút.\n\n## Chỉnh sửa tỉ lệ để hợp vóc dáng và túi tiền tại Việt Nam\n\nMượn phom rộng từ Tokyo hay Seoul không có nghĩa là chọn size lớn hơn hai bậc để rồi vai áo trễ xuống tận khuỷu tay. Hãy giữ đúng ba điểm neo: độ dài áo ngoài dừng quanh ngang hông để không che hết chân, ống quần rộng nhưng giữ độ suông thẳng thay vì dồn đống dưới gót giày, và ưu tiên chất vải cotton Oxford hoặc kaki vừa tầm từ các thương hiệu Việt thay cho những món đồ len nỉ dày nặng khó mặc quanh năm.\n\n## Nguồn tham khảo\n\n- [Highsnobiety — POPEYE Magazine and Streetwear’s Preppy Resurgence](https://www.highsnobiety.com/p/streetwear-preppy-fashion-ivy-league-style/)\n- [Sabukaru — Akio Hasegawa and Japan’s City Boy Aesthetic](https://sabukaru.online/articles/the-stylist-and-fashion-director-pioneering-japans-city-boy-trend-akio-hasegawa)\n- [Highsnobiety — Seoul Street Style Silhouettes](https://www.highsnobiety.com/p/seoul-street-style-february-2020/)",
      en: "Look across East Asian street style over the past decade and two aesthetics stand above fleeting hype: **Japanese City Boy** and **Korean Minimalism**. Both leave tight skinny cuts and loud graphics behind, yet each treats volume differently—Tokyo leans into relaxed Ivy-meets-skate layering, while Seoul favors quiet monochrome palettes and crisp, disciplined cuts.\n\n## From POPEYE magazine to the beauty of everyday garments\n\nJapan’s \"City Boy\" vocabulary grew out of *POPEYE* magazine (founded in 1976) and reached global cult status under fashion director Akio Hasegawa from 2012 to 2018. As features in Highsnobiety and Sabukaru note, Hasegawa’s styling celebrates ordinary daily staples—striped Oxford shirts, roomy chinos, soft cardigans, canvas totes, and grey suede New Balance runners—worn with unhurried comfort rather than stiff runway polish.\n\n## Tokyo City Boy: Ivy staples relaxed for wide trousers\n\nThe signature move is loosening American prep classics into breathable urban volume. Swap slim dress shirts for a slightly oversized striped Oxford worn easily over a white tee alongside wide cream khaki pants, suede runners, and a denim tote bag—academic polish tempered by relaxed skate ease.\n\n## Layering Oxford shirts, knit cardigans, and canvas totes\n\nFor cooler mornings or air-conditioned studios, layer a cream navy-trimmed knit cardigan over a relaxed light-blue Oxford shirt, wide indigo denim, and a plain black cap. You keep the textured *POPEYE* depth without trapping excess heat on local commutes.\n\n## Seoul minimalism: muted palettes and crisp cropped outerwear\n\nWhile Tokyo loves layered prep, Seoul street style leans cleaner and sharper: understated neutrals, boxy cropped jackets, and fluid black wide-leg denim. Pairing a structured beige flight jacket over a crisp pure-white Oxford shirt and clean low-top sneakers lets proportion and surface finish carry the entire look.\n\n## Adapting Tokyo and Seoul volume for Vietnamese proportions\n\nBorrowing Asian oversized styling does not mean buying two sizes too big. Keep outer layers cropped around hip height so your legs stay balanced, trim wide trousers so hems clear scooter pegs cleanly, and lean on breathable cotton Oxfords and mid-weight knits from Vietnamese brands suited to local weather and everyday budgets.\n\n## Sources\n\n- [Highsnobiety — POPEYE Magazine and Streetwear’s Preppy Resurgence](https://www.highsnobiety.com/p/streetwear-preppy-fashion-ivy-league-style/)\n- [Sabukaru — Akio Hasegawa and Japan’s City Boy Aesthetic](https://sabukaru.online/articles/the-stylist-and-fashion-director-pioneering-japans-city-boy-trend-akio-hasegawa)\n- [Highsnobiety — Seoul Street Style Silhouettes](https://www.highsnobiety.com/p/seoul-street-style-february-2020/)",
      ja: "この10年間のアジアのストリートファッションを振り返ると、特に息の長い影響力を持つのが**日本のシティボーイ**と**韓国ミニマリズム**の2つです。どちらもスキニーや大きなロゴから離れつつ、東京はアメリカン・トラッドを緩く着崩す方向へ、ソウルは色数を抑えたクリーンで直線的なシルエットへと進化しました。\n\n## 『POPEYE』から広がった「日常着の美しさ」\n\n「シティボーイ」というスタイルは1976年創刊の雑誌『POPEYE』を背景に、2012〜2018年にファッションディレクターの長谷川昭雄氏のもとで世界的に広まりました。ストライプのオックスフォードシャツ、ゆったりしたチノパン、柔らかなカーディガン、キャンバストート、グレースエードのランニングシューズなど、ごく普通の定番品を肩の力を抜いて着こなすのが魅力です。\n\n## 東京シティボーイ：アイビー定番 × ワイドチノ\n\nトラッドなアイテムを現代のゆとりあるボリュームで再構築するのが基本です。細身のドレスシャツをタックインする代わりに、やや大きめのストライプオックスフォードシャツを白Tの上からさらりと羽織り、クリーム色のワイドチノ、グレースエードスニーカー、デニムトートを合わせれば、知的でありながら気負いのない都会的スタイルになります。\n\n## オックスフォードシャツとカーディガンの軽やかな重ね着\n\n肌寒い朝や冷房の効いた室内では、重いコートの代わりにインディゴのラインが入ったクリーム色のVネックニットカーディガンをライトブルーのオックスフォードシャツに重ねましょう。ワイドなインディゴデニムと無地の黒キャップを添えれば、涼しさも保てる『POPEYE』らしいレイヤードが完成します。\n\n## ソウル流ミニマル：色を抑え、カッティングで魅せる\n\n東京の重ね着に対し、ソウルのストリートは落ち着いたニュートラルカラーと端正なショート丈アウターが持ち味です。ハリのあるベージュのショートジャケットに真っ白なオックスフォードシャツ、黒のワイドストレートデニムとミニマルなスエードスニーカーを合わせれば、装飾がなくてもシルエットの美しさが際立ちます。\n\n## 体格と気候に合わせてボリュームを調整するコツ\n\nオーバーサイズを取り入れるといっても、2サイズ上を買って袖が余りすぎるのは避けたいところ。アウターは腰骨あたりで止まる丈を選び、ワイドパンツは裾が引きずらない長さに整え、通気性の良いコットンオックスフォードや中肉厚のニットを選べば、一年中快適に楽しめます。\n\n## 参考リンク\n\n- [Highsnobiety — POPEYE Magazine and Streetwear’s Preppy Resurgence](https://www.highsnobiety.com/p/streetwear-preppy-fashion-ivy-league-style/)\n- [Sabukaru — Akio Hasegawa and Japan’s City Boy Aesthetic](https://sabukaru.online/articles/the-stylist-and-fashion-director-pioneering-japans-city-boy-trend-akio-hasegawa)\n- [Highsnobiety — Seoul Street Style Silhouettes](https://www.highsnobiety.com/p/seoul-street-style-february-2020/)",
    },
    outfitBlocks: [
      {
        title: {
          vi: "Tinh thần City Boy: Oxford sọc rộng + Quần Kaki kem",
          en: "Tokyo City Boy: Striped Oxford + Wide Cream Khakis",
          ja: "東京シティボーイ：ストライプオックスフォード＋クリームチノ",
        },
        productIds: [495, 865, 56, 2426],
        stylingNote: {
          vi: "Sơ mi Oxford sọc rộng phối kaki kem ống đứng, giày chạy da lộn xám và túi tote denim đúng tinh thần POPEYE.",
          en: "A boxy striped Oxford, wide cream khakis, grey suede runners, and a denim tote channel effortless Tokyo pacing.",
          ja: "ゆったりしたストライプシャツとクリームチノに、グレースエードランナーとデニムトートを合わせた王道シティボーイスタイル。",
        },
        afterSectionIndex: 1,
      },
      {
        title: {
          vi: "Ivy pha Streetwear: Cardigan + Oxford xanh + Jeans rộng",
          en: "Ivy Meets Street: Knit Cardigan + Oxford + Wide Denim",
          ja: "アイビー×ストリート：カーディガン＋ブルーオックスフォード＋ワイドデニム",
        },
        productIds: [543, 518, 494, 4152],
        stylingNote: {
          vi: "Cardigan len viền chàm khoác ngoài sơ mi Oxford xanh nhạt cùng jeans rộng và mũ đen gọn mắt cho ngày se mát.",
          en: "Layer a navy-trimmed knit cardigan over a sky-blue Oxford, wide denim, and a black cap for breezy afternoons.",
          ja: "ネイビーラインのニットカーディガンをブルーのオックスフォードシャツに重ね、ワイドデニムと黒キャップで引き締めた装い。",
        },
        afterSectionIndex: 2,
      },
      {
        title: {
          vi: "Minimal kiểu Seoul: Khoác be gọn + Sơ mi trắng + Jeans đen",
          en: "Seoul Minimalism: Cropped Beige Jacket + Pure White Oxford",
          ja: "ソウル・ミニマル：ショートベージュジャケット＋白オックスフォード",
        },
        productIds: [401, 91, 842, 64],
        stylingNote: {
          vi: "Áo khoác dáng lửng màu be trên sơ mi Oxford trắng và jeans đen ống rộng giữ đường nét sạch sẽ, hiện đại.",
          en: "Pair a cropped beige jacket over a pure white Oxford, wide black denim, and clean suede court sneakers.",
          ja: "ショート丈のベージュジャケットに純白オックスフォード、黒ワイドデニム、スエードスニーカーでまとめたクリーンな都会派。",
        },
        afterSectionIndex: 3,
      },
    ],
  },
];

export function getJournalArticles(): readonly JournalArticle[] {
  return JOURNAL_ARTICLES;
}

export function getJournalArticleBySlug(slug: string): JournalArticle | null {
  return JOURNAL_ARTICLES.find((article) => article.slug === slug) ?? null;
}

export function getJournalCategories(): Array<{
  slug: JournalCategorySlug;
  name: LocalizedText;
  count: number;
}> {
  const order: JournalCategorySlug[] = [
    "hom-nay-mac-gi",
    "phoi-do",
    "phong-cach-song",
    "xu-huong-bo-suu-tap",
  ];
  const map = new Map<JournalCategorySlug, { name: LocalizedText; count: number }>();
  for (const article of JOURNAL_ARTICLES) {
    const existing = map.get(article.category);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(article.category, { name: article.categoryName, count: 1 });
    }
  }
  return order
    .filter((slug) => map.has(slug))
    .map((slug) => ({
      slug,
      name: map.get(slug)!.name,
      count: map.get(slug)!.count,
    }));
}

export function getRelatedArticles(slug: string, limit = 3): JournalArticle[] {
  const current = getJournalArticleBySlug(slug);
  const candidates = JOURNAL_ARTICLES.filter((a) => a.slug !== slug);
  if (!current) return candidates.slice(0, limit);
  const sameCategory = candidates.filter((a) => a.category === current.category);
  const others = candidates.filter((a) => a.category !== current.category);
  return [...sameCategory, ...others].slice(0, limit);
}

export function getLatestArticles(limit = 3): JournalArticle[] {
  return JOURNAL_ARTICLES.slice(0, limit);
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function formatJournalDate(isoDate: string, lang: Language): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const [, year, month, day] = match;
  if (lang === "ja") {
    return `${year}年${Number(month)}月${Number(day)}日`;
  }
  if (lang === "en") {
    const monthName = EN_MONTHS[Number(month) - 1] ?? month;
    return `${Number(day)} ${monthName} ${year}`;
  }
  return `${day}/${month}/${year}`;
}
