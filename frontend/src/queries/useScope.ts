import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import { scopeOf } from "@/lib/queryClient";

/** Who is signed in and which society is active; part of every query key. */
export function useScope() {
  const token = useAuthStore((s) => s.token);
  const societyId = useSocietyStore((s) => s.activeSocietyId);
  return { scope: scopeOf(token, societyId), enabled: !!token };
}

/** The same scope outside a component (imperative reads that go through the query cache). */
export function currentScope() {
  return scopeOf(
    useAuthStore.getState().token,
    useSocietyStore.getState().activeSocietyId,
  );
}
