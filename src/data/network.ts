import savedSnapshot from '../../data/link-snapshot.json';
import discoveries from '../../data/link-discovery.json';
import { buildConnections, type LinkSnapshot, type DiscoveryRecord } from '../lib/connections';
import { selectNetwork } from '../lib/network';
import { submittedRecords } from './submissions';

export const linkSnapshot = savedSnapshot as LinkSnapshot;
const observedConnections = buildConnections(submittedRecords, linkSnapshot, discoveries as Record<string, DiscoveryRecord>);
export const network = selectNetwork(submittedRecords, observedConnections);
