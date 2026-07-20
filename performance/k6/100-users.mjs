import gatewayLoadTest, { createHandleSummary, createOptions } from './common.mjs';

export const options = createOptions(100);
export default gatewayLoadTest;
export const handleSummary = createHandleSummary('100-users', 100);