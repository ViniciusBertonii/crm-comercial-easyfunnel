import type { NextConfig } from "next";

// Fixa o fuso do processo Node em America/Sao_Paulo. Sem isso, qualquer código que rode no
// servidor (Server Components, Route Handlers) e use `new Date()` pra derivar "hoje" (via
// src/lib/dates.ts) fica sujeito ao fuso do host — normalmente UTC em produção — divergindo do
// fuso do usuário. O produto já assume um único fuso (Brasil) em outros lugares (ver
// supabase/migrations/20260831130300_calendar_events.sql); isso só torna essa suposição explícita
// e verdadeira também no processo do servidor, não só no navegador.
process.env.TZ = process.env.TZ ?? "America/Sao_Paulo";

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
