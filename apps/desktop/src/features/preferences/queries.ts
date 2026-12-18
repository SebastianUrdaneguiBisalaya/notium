import { preferencesQueryOptions } from "@notium/query";
import { preferencesTransport } from "../../lib/transport";

export const preferencesQuery = preferencesQueryOptions(preferencesTransport);
