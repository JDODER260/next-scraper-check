import Link from "next/link";

export default function Home() {
  return <main><h1>Home page</h1><Link href="/item/1" prefetch={false}>Item 1</Link></main>;
}
