import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  compress: true,
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),

  // FAQAT dev rejim uchun — LAN IP (telefon/boshqa qurilma) orqali dev serverni ochishga ruxsat.
  // Next.js 15+ standart holatda localhost'dan tashqari origin'larning dev-asset/HMR so'rovlarini
  // bloklaydi (shu sababli LAN IP'da sahifa hidratsiya bo'lmay spinner qotardi). Production'ga ta'siri yo'q.
  allowedDevOrigins: ["192.168.150.105", "192.168.*.*", "10.*.*.*", "172.16.*.*"],

  // Har deployning versiyasi (GitHub Actions'da GITHUB_SHA) — brauzer kodiga ham, serverga ham build paytida yoziladi.
  // Telefonda dasturning eski nusxasi kunlab ochiq qolsa (sahifa almashtirilmay — Next.js faqat sahifa o'tishida qayta
  // yuklaydi), components/YangiVersiya.tsx /api/health dagi versiyaga solishtirib «Dastur yangilandi» deydi. Lokalda — bo'sh.
  env: { NEXT_PUBLIC_VERSIYA: process.env.GITHUB_SHA?.slice(0, 12) || process.env.VERSIYA || "" },

  // Kichik VPS'da build xotirasini kamaytirish (lokalda allaqachon tekshiriladi)
  typescript: { ignoreBuildErrors: true },

  // Bundle analyzer off by default
  experimental: {
    optimizePackageImports: ["recharts"],
    // proxy.ts /api/* ga ishlaydi va so'rov tanasini xotirada nusxalaydi (standart 10MB — undan katta
    // rasm yuklash kesilib, buzilib qolardi). nginx client_max_body_size bilan bir xil: 20MB.
    proxyClientMaxBodySize: "20mb",
  },

  // Static assets long-term cache
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default nextConfig;
