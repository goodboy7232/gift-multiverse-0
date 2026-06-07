import { useLocation } from "wouter";
import {
  useAdminGetGiftCards,
  getAdminGetGiftCardsQueryKey,
  useGetMe,
  getGetMeQueryKey,
} from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { useEffect, useState } from "react";
import { Search, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

export default function AdminGiftCards() {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const [search, setSearch] = useState("");

  const { data: me } = useGetMe({ query: { enabled: !!token, queryKey: getGetMeQueryKey() } });

  const { data, isLoading } = useAdminGetGiftCards({
    query: { enabled: !!token, queryKey: getAdminGetGiftCardsQueryKey() },
  });

  useEffect(() => {
    if (!token) setLocation("/login");
    else if (me && me.role !== "admin") setLocation("/");
  }, [token, me, setLocation]);

  if (!token || (me && me.role !== "admin")) return null;

  const filtered = search
    ? data?.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    : data;

  return (
    <div className="container mx-auto px-4 py-10 max-w-5xl">
      <Link href="/admin" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 text-sm">
        <ArrowLeft className="h-4 w-4" /> Back to Admin
      </Link>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Gift Cards</h1>
          <p className="text-muted-foreground mt-1">Total: {data?.length ?? "..."} cards</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="pl-10 w-56 bg-background/50"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array(10).fill(0).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-5 text-xs font-medium text-muted-foreground uppercase px-4 pb-2 border-b border-border/30">
            <span className="col-span-2">Name</span>
            <span>Original</span>
            <span>Sale Price</span>
            <span>Status</span>
          </div>
          {filtered?.map((card) => (
            <div key={card.id} data-testid={`row-card-${card.id}`} className="grid grid-cols-5 items-center p-4 bg-card/30 border border-border/30 rounded-lg hover:border-primary/20 transition-colors">
              <div className="col-span-2">
                <p className="font-medium text-sm line-clamp-1">{card.name}</p>
                <p className="text-xs text-muted-foreground">-{card.discountPct}% off</p>
              </div>
              <span className="font-mono text-sm text-muted-foreground line-through">${Number(card.originalPrice).toFixed(2)}</span>
              <span className="font-mono text-sm text-cyan-400">${Number(card.sellPrice).toFixed(2)}</span>
              <Badge
                variant="outline"
                className={card.stock > 0 ? "bg-green-500/10 text-green-400 border-green-500/20 text-xs" : "bg-red-500/10 text-red-400 border-red-500/20 text-xs"}
              >
                {card.stock > 0 ? `${card.stock} left` : "Sold Out"}
              </Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
