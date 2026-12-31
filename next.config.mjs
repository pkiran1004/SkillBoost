export default {
  poweredByHeader: false,
  experimental: { cpus: 2 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: Object.entries({
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "X-Frame-Options": "DENY",
          "Permissions-Policy":
            "camera=(), microphone=(), geolocation=(), payment=()",
          "Cross-Origin-Resource-Policy": "same-origin",
        }).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};
