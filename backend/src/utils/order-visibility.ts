/**
 * A seller may see an order only once the buyer finished the first payment step.
 * Use this in every query that shows a seller their orders, so none can forget it.
 */
export const RELEASED_TO_SELLER = `payment_status <> 'awaiting'`;
