// Use the same identity for graph destinations and trace drill-downs. Never expose
// URL paths, query parameters, credentials or database connection strings as labels.
const dependencyAddress = (prefix = "") => `coalesce(
  nullIf(${prefix}span_attributes['peer.service'], ''),
  nullIf(${prefix}span_attributes['server.address'], ''),
  nullIf(${prefix}span_attributes['net.peer.name'], ''),
  nullIf(${prefix}span_attributes['http.host'], ''),
  nullIf(${dependencyName(`${prefix}span_attributes['url.full']`)}, ''),
  nullIf(${dependencyName(`${prefix}span_attributes['http.url']`)}, ''),
  nullIf(${prefix}span_attributes['db.system.name'], ''),
  nullIf(${prefix}span_attributes['db.system'], ''),
  ${prefix}span_attributes['messaging.system'])`;

// Extract the authority rather than domain(): ClickHouse rejects single-label
// hosts (localhost, postgres) in domain(), silently losing nodes and their edges.
const dependencyName = (address: string) =>
  `lowerUTF8(extract(replaceRegexpOne(if(position(${address}, '://') > 0, ${address}, concat('http://', ${address})), '://[^/?#]*@', '://'), '^[a-zA-Z][a-zA-Z0-9+.-]*://(\\[[0-9a-fA-F:]+\\]|[^:/?#@[:space:]]+)(?::[0-9]+)?(?:[/?#]|$)'))`;

// A database driver's HTTP child is transport for the same call, not another
// external dependency. Require explicit identity plus a complete matching endpoint.
const dependencyTransportMatch = (span: string, parent: string) => {
  const url = (prefix: string) =>
    `coalesce(nullIf(${prefix}span_attributes['url.full'], ''), ${prefix}span_attributes['http.url'])`;
  const host = (prefix: string) =>
    `lowerUTF8(coalesce(nullIf(${prefix}span_attributes['server.address'], ''), nullIf(${prefix}span_attributes['net.peer.name'], ''), ${dependencyName(url(prefix))}))`;
  const port = (prefix: string) =>
    `coalesce(nullIf(${prefix}span_attributes['server.port'], ''), nullIf(${prefix}span_attributes['net.peer.port'], ''), nullIf(extract(${url(prefix)}, '://[^/?#]*:([0-9]+)(?:[/?#]|$)'), ''), multiIf(startsWith(lowerUTF8(${url(prefix)}), 'https://'), '443', startsWith(lowerUTF8(${url(prefix)}), 'http://'), '80', ''))`;
  const system = (prefix: string) =>
    `coalesce(nullIf(${prefix}span_attributes['db.system.name'], ''), nullIf(${prefix}span_attributes['db.system'], ''), ${prefix}span_attributes['messaging.system'])`;
  return `(${span}service_name = ${parent}service_name
    AND ${span}kind = 3 AND ${parent}kind IN (3, 4) AND ${system(span)} = '' AND ${system(parent)} != ''
    AND (${span}span_attributes['http.method'] != '' OR ${span}span_attributes['http.request.method'] != '')
    AND ${host(span)} != '' AND ${port(span)} != ''
    AND ${host(span)} = ${host(parent)} AND ${port(span)} = ${port(parent)})`;
};

export { dependencyAddress, dependencyName, dependencyTransportMatch };
