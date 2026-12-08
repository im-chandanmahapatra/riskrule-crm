import { data as stateData } from "../core/state.mjs";
import { isHr as selIsHr, isOwner as selIsOwner } from "../core/state-selectors.mjs";

export const data = () => stateData;
export const isHr = selIsHr;
export const isOwner = selIsOwner;
