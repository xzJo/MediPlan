import net from "net";

export async function GET() {
  const url = process.env.DATABASE_URL ?? "";
  const hostMatch = url.match(/@([^:/]+)(?::(\d+))?/);
  const host = hostMatch ? hostMatch[1] : "db.usotyomwyrxjncjocbmd.supabase.co";
  const port = hostMatch && hostMatch[2] ? Number(hostMatch[2]) : 5432;

  return new Promise<Response>((resolve) => {
    const socket = new net.Socket();
    let done = false;
    socket.setTimeout(5000);

    socket.on("connect", () => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(
        new Response(JSON.stringify({ ok: true, host, port }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
    });

    socket.on("error", (err) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(
        new Response(
          JSON.stringify({ ok: false, error: err.message, host, port }),
          {
            status: 502,
            headers: { "content-type": "application/json" },
          }
        )
      );
    });

    socket.on("timeout", () => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(
        new Response(
          JSON.stringify({ ok: false, error: "timeout", host, port }),
          {
            status: 504,
            headers: { "content-type": "application/json" },
          }
        )
      );
    });

    socket.connect(port, host);
  });
}
