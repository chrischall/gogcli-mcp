import { authToolsFor } from '../../gogcli-mcp/src/lib.js';
import { registerExtraConfigTools } from '../src/tools/config-extra.js';
import { describeToolAnnotations, LOCAL_AUTH_TOOLS } from '../../gogcli-mcp/tests/support/tool-annotations.js';

// The same registrar list src/index.ts hands to runMcp.
describeToolAnnotations([authToolsFor('gmail'), registerExtraConfigTools] as never, {
  tools: 17,
  // 3 auth + config set/unset and no-send set/remove (gogcli safety profile: agent-safe false).
  destructive: 7,
  // gog config only reads and writes gog's local config file.
  local: [
    ...LOCAL_AUTH_TOOLS,
    'gog_config_keys',
    'gog_config_get',
    'gog_config_list',
    'gog_config_path',
    'gog_config_set',
    'gog_config_unset',
    'gog_config_no_send_list',
    'gog_config_no_send_set',
    'gog_config_no_send_remove',
  ],
});
