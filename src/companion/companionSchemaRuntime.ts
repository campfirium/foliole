import { config } from 'zod';

// The content security policy forbids generated code, yet zod probes for it as soon as a schema is defined and every
// probe is reported as a violation. This module therefore loads before anything that defines a schema.
config({ jitless: true });
