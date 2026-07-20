import gatewayLoadTest, { createHandleSummary, createOptions } from './common.mjs';

export const options = createOptions(10);
export default gatewayLoadTest;
export const handleSummary = createHandleSummary('10-users', 10);