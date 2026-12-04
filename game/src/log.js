// The expedition log: every discovery, trade and mishap the survey ship
// records, stamped with the expedition day. The log panel is one of the
// things the screenshots must show, so entries are short and concrete.

export function createLog() {
  return { entries: [] };
}

export function addLogEntry(log, day, kind, text) {
  const entry = { day, kind, text };
  log.entries.push(entry);
  return entry;
}

export function logDiscovery(log, day, planetName, what) {
  return addLogEntry(log, day, 'discovery', `${planetName}: ${what}`);
}

export function logWarning(log, day, text) {
  return addLogEntry(log, day, 'warning', text);
}

export function logTrade(log, day, text) {
  return addLogEntry(log, day, 'trade', text);
}

export function recentEntries(log, count) {
  return log.entries.slice(-count);
}

export function discoveryCount(log) {
  return log.entries.filter((e) => e.kind === 'discovery').length;
}
