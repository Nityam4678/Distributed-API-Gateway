import gatewayLoadTest, { createHandleSummary, createOptions } from './common.mjs';

export const options = createOptions(1000);
export default gatewayLoadTest;
export const handleSummary = createHandleSummary('1000-users', 1000);