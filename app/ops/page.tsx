import LocalDateTime from "@/app/components/LocalDateTime";
import { getReputationQueue } from "@/lib/queue";
import { getRedis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { WORKER_HEARTBEAT_KEY } from "@/lib/worker-heartbeat";

export const dynamic = "force-dynamic";

export default async function OpsPage() {
  let db = "down";
  let redis = "down";
  let worker = "down";
  let workerHeartbeat: { updatedAt?: string; pid?: number; version?: string } | null = null;

  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
  } catch {
    db = "down";
  }

  try {
    const redisClient = getRedis();
    const [pong, heartbeat] = await Promise.all([redisClient.ping(), redisClient.get(WORKER_HEARTBEAT_KEY)]);
    redis = pong === "PONG" ? "up" : "down";
    if (heartbeat) {
      worker = "up";
      try {
        const parsed = JSON.parse(heartbeat) as { updatedAt?: string; pid?: number; version?: string };
        workerHeartbeat = parsed;
      } catch {
        workerHeartbeat = null;
      }
    }
  } catch {
    redis = "down";
  }

  const [queueCounts, recentFailures] = await Promise.all([
    getReputationQueue().getJobCounts("waiting", "active", "delayed", "failed", "completed"),
    prisma.queueJob.findMany({
      where: {
        status: {
          in: ["failed_terminal", "retry_scheduled"],
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      take: 20,
    }),
  ]);

  return (
    <section className="grid">
      <article className="card">
        <h1>Operations</h1>
        <div className="inline" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
          <span className={`badge ${db === "up" ? "badge-ok" : "badge-danger"}`}>DB: {db}</span>
          <span className={`badge ${redis === "up" ? "badge-ok" : "badge-danger"}`}>Redis: {redis}</span>
          <span className={`badge ${worker === "up" ? "badge-ok" : "badge-danger"}`}>Worker: {worker}</span>
        </div>

        {workerHeartbeat?.updatedAt ? (
          <p className="small" style={{ marginTop: "0.6rem" }}>
            Worker heartbeat: <LocalDateTime iso={workerHeartbeat.updatedAt} /> (pid {workerHeartbeat.pid ?? "?"}, version{" "}
            {workerHeartbeat.version ?? "?"})
          </p>
        ) : null}
      </article>

      <article className="card">
        <h2>Queue Metrics</h2>
        <div className="inline" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
          <span className="badge">waiting: {queueCounts.waiting ?? 0}</span>
          <span className="badge">active: {queueCounts.active ?? 0}</span>
          <span className="badge">delayed: {queueCounts.delayed ?? 0}</span>
          <span className="badge badge-ok">completed: {queueCounts.completed ?? 0}</span>
          <span className="badge badge-danger">failed: {queueCounts.failed ?? 0}</span>
        </div>
      </article>

      <article className="card">
        <h2>Recent Failures</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Created</th>
                <th>Type</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Error Code</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {recentFailures.map((job) => (
                <tr key={job.id}>
                  <td>
                    <LocalDateTime iso={job.createdAt.toISOString()} />
                  </td>
                  <td>{job.type}</td>
                  <td>{job.status}</td>
                  <td>
                    {job.attempts}/{job.maxAttempts}
                  </td>
                  <td>{job.errorCode ?? "-"}</td>
                  <td>{job.error ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}

