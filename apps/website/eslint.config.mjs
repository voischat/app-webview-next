import blocklist from './uno.blocklist.json' with { type: 'json' }
import { templateConfig } from 'eslint-config'

export default templateConfig({ blocklist, unoConfigPath: './uno.config.ts' })
