import gatewayLoadTest, { createHandleSummary, createOptions } from './common.mjs';

export const options = createOptions(500);
export default gatewayLoadTest;
export const handleSummary = createHandleSummary('500-users', 500);