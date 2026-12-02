package com.codeseek.rag.config;

import com.codeseek.rag.tool.RepoTools;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * MCP Server 配置。
 *
 * <p>把 {@link RepoTools} 中的检索工具注册为 MCP 工具，
 * 外部 MCP Client（如 Claude Desktop）可直接调用。</p>
 */
@Configuration
public class McpConfig {

    /**
     * 注册仓库检索工具。
     *
     * @param tools 检索工具
     * @return 工具回调提供者
     */
    @Bean
    ToolCallbackProvider repoMcpTools(RepoTools tools) {
        return MethodToolCallbackProvider.builder()
                .toolObjects(tools)
                .build();
    }
}
