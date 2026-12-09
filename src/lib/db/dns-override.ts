import dns from 'node:dns';

/**
 * Some machines' Node resolver points at 127.0.0.1 and fails mongodb+srv lookups
 * ("querySrv ECONNREFUSED"). MONGODB_DNS_SERVERS supplies explicit DNS servers.
 * Called at server start (src/instrumentation.ts) and again before connecting.
 * No `server-only` import: instrumentation loads outside the React server graph.
 */
export function applyDnsOverride(): void {
  const dnsServers = process.env.MONGODB_DNS_SERVERS;
  if (dnsServers) {
    const servers = dnsServers
      .split(',')
      .map((server) => server.trim())
      .filter(Boolean);
    // Set both: in the Next server process they are separate resolvers, and the MongoDB
    // driver uses dns.promises for its SRV lookup.
    dns.setServers(servers);
    dns.promises.setServers(servers);
  }
}
