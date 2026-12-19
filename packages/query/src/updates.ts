import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { UseMutationOptions, UseQueryOptions } from "@tanstack/react-query";
import type { DownloadProgress, UpdateStatus } from "@notium/ipc";

/** A platform supplies the running version and how to replace it. */
export interface UpdateTransport {
  currentVersion(): Promise<string>;
  checkForUpdate(): Promise<UpdateStatus>;
  installUpdate(onProgress: (progress: DownloadProgress) => void): Promise<unknown>;
}

export const versionKey = ["version"] as const;
export const updateKey = ["update"] as const;

export function versionQueryOptions(
  transport: UpdateTransport,
): UseQueryOptions<string, unknown, string, typeof versionKey> {
  return queryOptions({
    queryKey: versionKey,
    queryFn: () => transport.currentVersion(),
    staleTime: Infinity,
  });
}

/** Checks once per launch; asking again is explicit. */
export function updateQueryOptions(
  transport: UpdateTransport,
): UseQueryOptions<UpdateStatus, unknown, UpdateStatus, typeof updateKey> {
  return queryOptions({
    queryKey: updateKey,
    queryFn: () => transport.checkForUpdate(),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export function installUpdateOptions(
  transport: UpdateTransport,
  onProgress: (progress: DownloadProgress) => void,
): UseMutationOptions<unknown, unknown, void> {
  return mutationOptions({
    mutationKey: ["update", "install"],
    mutationFn: () => transport.installUpdate(onProgress),
  });
}
