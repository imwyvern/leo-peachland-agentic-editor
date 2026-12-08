import { Suspense } from "react";
import PlayApp from "@/components/play/PlayApp";

export default function Page() {
  return (
    <Suspense fallback={<p className="boot">正在打开试玩…</p>}>
      <PlayApp />
    </Suspense>
  );
}
