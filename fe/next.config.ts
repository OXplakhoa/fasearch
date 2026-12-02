import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    qualities: [75, 85],
    minimumCacheTTL: 86400,
  },
  async redirects() {
    return [
      { source: "/case-study", destination: "/about", permanent: true },
      { source: "/nam", destination: "/san-pham", permanent: true },
      { source: "/nu", destination: "/san-pham", permanent: true },
      { source: "/kenh-ban", destination: "/quan-tri", permanent: true },
      { source: "/kenh-ban/pos", destination: "/quan-tri/pos", permanent: true },
      { source: "/kenh-ban/don-hang", destination: "/quan-tri/don-hang", permanent: true },
      { source: "/kenh-ban/don-hang/:path*", destination: "/quan-tri/don-hang", permanent: true },
      { source: "/kenh-ban/nhap-kho", destination: "/quan-tri/phieu-nhap", permanent: true },
      { source: "/kenh-ban/ton-kho", destination: "/quan-tri/ton-kho", permanent: true },
      { source: "/kenh-ban/kiem-ke", destination: "/quan-tri/kiem-ke", permanent: true },
      { source: "/kenh-ban/nhap-kho/:path*", destination: "/quan-tri/phieu-nhap", permanent: false },
      { source: "/kenh-ban/ton-kho/:path*", destination: "/quan-tri/ton-kho", permanent: false },
      { source: "/kenh-ban/kiem-ke/:path*", destination: "/quan-tri/kiem-ke", permanent: false },
      { source: "/kenh-ban/kho/:path*", destination: "/quan-tri/ton-kho", permanent: false },
      { source: "/kenh-ban/chuyen-kho/:path*", destination: "/quan-tri/phieu-xuat?exportType=TRANSFER", permanent: false },
      { source: "/kenh-ban/chung-tu/:path*", destination: "/quan-tri/ton-kho/chung-tu", permanent: false },
      { source: "/kenh-ban/canh-bao/:path*", destination: "/quan-tri/ton-kho?status=ATTENTION&sort=AVAILABLE_ASC", permanent: false },
      { source: "/kenh-ban/voucher", destination: "/quan-tri/khuyen-mai", permanent: true },
      { source: "/kenh-ban/bao-cao", destination: "/quan-tri/bao-cao", permanent: true },
      { source: "/kenh-ban/:path*", destination: "/quan-tri", permanent: true },
      { source: "/he-thong/phan-quyen", destination: "/quan-tri", permanent: true },
      { source: "/he-thong/phan-quyen/:path*", destination: "/quan-tri", permanent: true },
      { source: "/he-thong/sao-luu", destination: "/quan-tri", permanent: true },
      { source: "/he-thong/sao-luu/:path*", destination: "/quan-tri", permanent: true },
    ];
  },
};

export default nextConfig;
