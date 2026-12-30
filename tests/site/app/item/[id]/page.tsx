import { Suspense } from "react";

async function Slow() {
  await new Promise((done) => setTimeout(done, 300));
  return <p>Slow part</p>;
}

export default async function Item({ params }: { params: Promise<{ id: string }> }) {
  return <main><h1>Item {(await params).id}</h1><Suspense fallback={<p>Waiting</p>}><Slow /></Suspense></main>;
}
