// `orca plugin check` renders the panel with the worker over an empty telemetry store.
import { defineCheck } from 'orca/testing';

export default defineCheck({ fresh: {} });
