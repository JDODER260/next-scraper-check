export const getServerSideProps = async () => ({ props: { said: "from the pages folder" } });
export default function Old({ said }: { said: string }) {
  return <h1>Old page {said}</h1>;
}
