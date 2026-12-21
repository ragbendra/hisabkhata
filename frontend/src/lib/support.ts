import { useQuery } from "@tanstack/react-query";

export interface Support { email: string; whatsapp: string }

/** Shown even when the server cannot be reached, so a locked-out owner still has a way to ask for help. */
const FALLBACK: Support = { email: "raghabendrashah.dev@gmail.com", whatsapp: "+9779861568555" };

export function useSupport(): Support {
  const q = useQuery({
    queryKey: ["public-status"],
    queryFn: async () => {
      const r = await fetch("/api/public/status");
      if (!r.ok) throw new Error("status");
      return (await r.json()) as { support?: Support };
    },
    staleTime: 3600_000,
    retry: false,
  });
  return q.data?.support ?? FALLBACK;
}

export const waLink = (n: string) => `https://wa.me/${n.replace(/\D/g, "")}`;
