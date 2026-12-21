/** Generate the original Client-face artifacts before a Client imports its own metadata. */
import { typertPlugin } from '@deepseek-ai/dsh-typert-generator/tsdown'

// The original hook analyzes source without repeating project diagnostics.
// The caller must subsequently pass Client tsc before publishing its bundle.
typertPlugin({ mode: 'workspace', faces: ['client'] }).writeBundle({ dir: process.cwd() })
