import { useState } from "react";
import { useLocation } from "wouter";
import {
  useAdminGetOrders,
  getAdminGetOrdersQueryKey,
  useGetMe,
  getGetMeQueryKey,
} from "@workspace/api-client-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adminMarkOrderPaid } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/lib/auth";
import { useEffect } from "react";
import { ShoppingBag, ArrowLeft, CheckCircle, X, Copy } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";

function statusBadge(status: string) {
  const map: Record<string, string> = {
    completed: "bg-green-500/10 text-green-400 border-green-500/20",
    pending: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    processing: "bg-blue-500/10 text-blue-400 border-blue-500/20",
    cancelled: "bg-red-500/10 text-red-400 border-red-500/20",
  };
  return map[status] ?? "bg-muted/20 text-muted-foreground";
}

interface PayModalProps {
  orderId: number;
  totalPrice: number;
  cardName: string | null;
  onClose: () => void;
  onSuccess: (code: string | null) => void;
}

function PayModal({ orderId, totalPrice, cardName, onClose, onSuccess }: PayModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<"bank_transfer" | "usdt">("bank_transfer");
  const [paymentRef, setPaymentRef] = useState("");
  const { token } = useAuth();
  const { toast } = useToast();

  const mutation = useMutation({
    mutationFn: () =>
      adminMarkOrderPaid(orderId, { paymentMethod, paymentRef }, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    onSuccess: (data) => {
      toast({ title: "Order marked as paid", description: `Order #${orderId} confirmed.` });
      onSuccess((data as any).giftCardCode ?? null);
    },
    onError: () => {
      toast({ title: "Failed to confirm payment", variant: "destructive" });
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Confirm Payment</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl text-sm text-amber-400">
          Order #{orderId} · {cardName ?? "Gift Card"} · <span className="font-mono font-bold">${totalPrice.toFixed(2)}</span>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-sm font-medium mb-1 block">Payment Method</label>
            <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as "bank_transfer" | "usdt")}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="usdt">USDT</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">Payment Reference / TX Hash</label>
            <Input
              placeholder="e.g. TXN-2026-ABCD or 0xabc123..."
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
            />
          </div>
        </div>

        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            className="flex-1 bg-green-600 hover:bg-green-500"
            onClick={() => mutation.mutate()}
            disabled={!paymentRef.trim() || mutation.isPending}
          >
            <CheckCircle className="w-4 h-4 mr-2" />
            {mutation.isPending ? "Confirming..." : "Mark as Paid"}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface CodeRevealProps {
  code: string;
  orderId: number;
  onClose: () => void;
}

function CodeReveal({ code, orderId, onClose }: CodeRevealProps) {
  const { toast } = useToast();

  function copy() {
    navigator.clipboard.writeText(code);
    toast({ title: "Copied to clipboard" });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-card border border-green-500/30 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-green-400">Payment Confirmed!</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-muted-foreground">Order #{orderId} is now complete. Gift card code:</p>
        <div className="flex items-center gap-2 p-4 bg-background rounded-xl border border-border font-mono text-cyan-400 text-sm break-all">
          <span className="flex-1">{code}</span>
          <button onClick={copy} className="shrink-0 hover:text-cyan-300 transition-colors">
            <Copy className="h-4 w-4" />
          </button>
        </div>
        <Button className="w-full" onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}

export default function AdminOrders() {
  const [, setLocation] = useLocation();
  const { token } = useAuth();
  const { data: me } = useGetMe({ query: { enabled: !!token, queryKey: getGetMeQueryKey() } });
  const queryClient = useQueryClient();
  const { data: orders, isLoading } = useAdminGetOrders(
    undefined,
    { query: { enabled: !!token, queryKey: getAdminGetOrdersQueryKey() } }
  );

  const [payModal, setPayModal] = useState<{ id: number; totalPrice: number; cardName: string | null } | null>(null);
  const [revealCode, setRevealCode] = useState<{ code: string; orderId: number } | null>(null);

  useEffect(() => {
    if (!token) setLocation("/login");
    else if (me && me.role !== "admin") setLocation("/");
  }, [token, me, setLocation]);

  if (!token || (me && me.role !== "admin")) return null;

  function handlePaySuccess(code: string | null) {
    setPayModal(null);
    queryClient.invalidateQueries({ queryKey: getAdminGetOrdersQueryKey() });
    if (code) {
      setRevealCode({ code, orderId: payModal?.id ?? 0 });
    }
  }

  return (
    <div className="container mx-auto px-4 py-10 max-w-4xl">
      {payModal && (
        <PayModal
          orderId={payModal.id}
          totalPrice={payModal.totalPrice}
          cardName={payModal.cardName}
          onClose={() => setPayModal(null)}
          onSuccess={handlePaySuccess}
        />
      )}
      {revealCode && (
        <CodeReveal
          code={revealCode.code}
          orderId={revealCode.orderId}
          onClose={() => setRevealCode(null)}
        />
      )}

      <Link href="/admin" className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6 text-sm">
        <ArrowLeft className="h-4 w-4" /> Back to Admin
      </Link>
      <h1 className="text-3xl font-bold tracking-tight mb-2">All Orders</h1>
      <p className="text-muted-foreground mb-8">
        Platform-wide order history · Pending orders require payment confirmation
      </p>

      {isLoading ? (
        <div className="space-y-3">{Array(8).fill(0).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div>
      ) : !orders?.length ? (
        <div className="text-center py-20 text-muted-foreground">
          <ShoppingBag className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p>No orders yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div
              key={order.id}
              data-testid={`row-order-${order.id}`}
              className="flex items-center justify-between p-5 bg-card/50 border border-border/50 rounded-xl gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">{order.giftCardName ?? `Order #${order.id}`}</p>
                {order.giftCardBrand && <p className="text-xs text-cyan-400">{order.giftCardBrand}</p>}
                <p className="text-sm text-muted-foreground">User: {order.username ?? `#${order.userId}`}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(order.createdAt).toLocaleString()}
                  {order.paymentMethod ? ` · via ${order.paymentMethod.replace("_", " ")}` : ""}
                  {order.paymentRef ? ` · ref: ${order.paymentRef.slice(0, 12)}…` : ""}
                </p>
              </div>
              <div className="text-right space-y-2 shrink-0">
                <p className="font-mono font-bold text-cyan-400">${order.totalPrice.toFixed(2)}</p>
                <p className="text-xs text-muted-foreground">qty: {order.quantity}</p>
                <Badge variant="outline" className={`text-xs ${statusBadge(order.status)}`}>
                  {order.status}
                </Badge>
                {order.status === "pending" && (
                  <div>
                    <Button
                      size="sm"
                      className="mt-1 bg-green-600 hover:bg-green-500 text-white text-xs h-7"
                      onClick={() => setPayModal({ id: order.id, totalPrice: order.totalPrice, cardName: order.giftCardName ?? null })}
                    >
                      <CheckCircle className="w-3 h-3 mr-1" /> Mark Paid
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
