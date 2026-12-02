package com.codeseek.rag.client;

import com.codeseek.rag.model.RepoHit;
import com.codeseek.repository.entity.Repository;
import com.codeseek.repository.mapper.RepositoryMapper;
import com.codeseek.semantic.model.SemanticSearchItem;
import com.codeseek.semantic.model.SemanticSearchResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Python 向量检索服务的 HTTP 封装。
 *
 * <p>Java 端不自建向量索引，直接复用 Python 服务的语义检索结果，
 * 再按仓库 ID 从 MySQL 补全 README，供生成层组装上下文。</p>
 */
@Component
public class RepoSearchClient {

    private static final Logger LOGGER = LoggerFactory.getLogger(RepoSearchClient.class);

    private final RestClient restClient;

    private final RepositoryMapper repositoryMapper;

    private final String serviceBaseUrl;

    /**
     * 创建 Python 检索客户端。
     *
     * @param restClientBuilder Spring Boot 自动配置的 RestClient 构建器
     * @param repositoryMapper  仓库 Mapper，用于补全 README
     * @param baseUrl           Python 检索服务地址
     */
    public RepoSearchClient(
            RestClient.Builder restClientBuilder,
            RepositoryMapper repositoryMapper,
            @Value("${rag.python-search-url:http://127.0.0.1:8080}") String baseUrl
    ) {
        this.repositoryMapper = repositoryMapper;
        this.serviceBaseUrl = normalizeBaseUrl(baseUrl);
        this.restClient = createRestClient(restClientBuilder, this.serviceBaseUrl);
    }

    /**
     * 创建带超时配置的 RestClient。
     *
     * @param builder Spring Boot 的 RestClient 构建器
     * @param baseUrl Python 服务地址
     * @return RestClient
     */
    private static RestClient createRestClient(RestClient.Builder builder, String baseUrl) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(2_000);
        requestFactory.setReadTimeout(30_000);

        return builder
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * 去掉地址末尾斜杠。
     *
     * @param baseUrl 原始地址
     * @return 规范化地址
     */
    private static String normalizeBaseUrl(String baseUrl) {
        return baseUrl == null ? "" : baseUrl.replaceAll("/+$", "");
    }

    /**
     * 执行语义检索并补全 README。
     *
     * <p>检索失败时降级为空列表，由上层直接拒答，避免整个问答接口 500。</p>
     *
     * @param query 检索关键词
     * @param topK  返回条数
     * @return 按相关度降序排列的仓库命中结果
     */
    public List<RepoHit> search(String query, int topK) {
        if (!StringUtils.hasText(query)) {
            return List.of();
        }
        int limit = Math.max(1, Math.min(topK, 20));

        List<SemanticSearchItem> items;
        try {
            SemanticSearchResponse response = restClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/search")
                            .queryParam("q", query)
                            .queryParam("topK", limit)
                            .build())
                    .retrieve()
                    .body(SemanticSearchResponse.class);
            items = (response == null || response.results() == null)
                    ? List.of()
                    : response.results().stream().filter(item -> item != null && item.id() != null).toList();
        } catch (Exception exception) {
            LOGGER.warn("Python 检索调用失败：query='{}'，服务地址={}，原因={}",
                    query, serviceBaseUrl, exception.getMessage());
            return List.of();
        }

        if (items.isEmpty()) {
            return List.of();
        }

        Map<Long, Repository> repositories = loadRepositories(items);
        List<RepoHit> hits = new ArrayList<>(items.size());
        for (SemanticSearchItem item : items) {
            Repository repository = repositories.get(item.id());
            String fullName = item.fullName() != null
                    ? item.fullName()
                    : repository == null ? null : repository.getFullName();
            String url = item.htmlUrl() != null
                    ? item.htmlUrl()
                    : repository == null ? null : repository.getHtmlUrl();
            String readme = repository == null ? null : repository.getReadme();
            double score = item.score() == null ? 0D : item.score();
            hits.add(new RepoHit(item.id(), fullName, url, null, null, score, readme));
        }
        return hits;
    }

    /**
     * 按 ID 批量读取仓库 README。
     *
     * <p>元数据补全不是检索主链路，数据库异常时降级为不携带 README。</p>
     *
     * @param items 检索结果
     * @return 仓库 ID 到实体的映射
     */
    private Map<Long, Repository> loadRepositories(List<SemanticSearchItem> items) {
        List<Long> ids = items.stream().map(SemanticSearchItem::id).toList();
        Map<Long, Repository> repositories = new HashMap<>(ids.size());
        try {
            for (Repository repository : repositoryMapper.selectByIdsInOrder(ids)) {
                repositories.put(repository.getId(), repository);
            }
        } catch (Exception exception) {
            LOGGER.warn("仓库 README 补全失败，仅使用检索结果：原因={}", exception.getMessage());
        }
        return repositories;
    }
}
