import gatewayLoadTest, { createHandleSummary, createOptions } from './common.mjs';

export const options = createOptions(5000);
export default gatewayLoadTest;
export const handleSummary = createHandleSummary('5000-users', 5000);