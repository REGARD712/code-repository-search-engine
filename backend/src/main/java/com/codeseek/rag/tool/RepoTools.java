package com.codeseek.rag.tool;

import com.codeseek.rag.client.RepoSearchClient;
import com.codeseek.rag.model.RepoHit;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.stream.Collectors;

/**
 * 暴露给模型的仓库检索工具。
 *
 * <p>同时用于 Agent 版问答和 MCP Server。</p>
 */
@Component
public class RepoTools {

    private static final int MAX_README_PREVIEW = 200;

    private final RepoSearchClient repoSearchClient;

    /**
     * 创建检索工具。
     *
     * @param repoSearchClient Python 检索客户端
     */
    public RepoTools(RepoSearchClient repoSearchClient) {
        this.repoSearchClient = repoSearchClient;
    }

    /**
     * 在代码仓库库中做语义检索。
     *
     * @param query 检索关键词短语
     * @param topK  返回条数，1-10，默认 5
     * @return 检索结果文本，无结果时返回提示
     */
    @Tool(description = """
            在代码仓库库中做语义检索，用于查找某类项目的推荐。
            当用户想找"有什么项目""推荐几个""有没有 xx 的仓库"时调用。
            query 使用关键词短语，不要传完整问句。""")
    public String searchRepos(
            @ToolParam(description = "检索关键词，例如：spring boot 教学项目") String query,
            @ToolParam(description = "返回条数，1-10，默认 5", required = false) Integer topK
    ) {
        int limit = topK == null ? 5 : Math.max(1, Math.min(topK, 10));
        List<RepoHit> hits = repoSearchClient.search(query, limit);
        if (hits.isEmpty()) {
            return "没有检索到相关仓库，可以换个关键词再试。";
        }
        return hits.stream()
                .map(hit -> "%s | %s | 相关度%.2f | %s".formatted(
                        hit.fullName() == null ? "仓库#" + hit.repoId() : hit.fullName(),
                        hit.url() == null ? "" : hit.url(),
                        hit.score() == null ? 0D : hit.score(),
                        preview(hit.readme())))
                .collect(Collectors.joining(System.lineSeparator()));
    }

    /**
     * 截取 README 预览，控制工具返回的 token 量。
     *
     * @param readme README 内容
     * @return 预览文本
     */
    private static String preview(String readme) {
        if (readme == null) {
            return "";
        }
        return readme.length() <= MAX_README_PREVIEW
                ? readme
                : readme.substring(0, MAX_README_PREVIEW);
    }
}
