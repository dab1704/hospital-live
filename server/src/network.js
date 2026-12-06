/** This computer's addresses on the local network, so a phone on the same Wi-Fi can connect. */
import os from 'node:os';

export function lanUrls(port) {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => `http://${address.address}:${port}`);
}
