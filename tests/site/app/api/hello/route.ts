export const GET = () => Response.json({ hello: "there" });
export const POST = async (request: Request) => Response.json({ got: await request.text() });
