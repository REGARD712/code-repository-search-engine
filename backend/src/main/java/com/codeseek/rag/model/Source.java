package com.codeseek.rag.model;

/**
 * 答案引用的仓库来源。
 *
 * <p>{@code index} 与答案正文中的 {@code [n]} 标号一一对应，前端据此渲染可点击链接。</p>
 *
 * @param index    引用序号，从 1 开始
 * @param repoId   仓库数据库主键
 * @param fullName 仓库全名
 * @param url      仓库网页地址
 * @param stars    star 数，当前数据源未提供时为 {@code null}
 * @param lang     主要语言，当前数据源未提供时为 {@code null}
 * @param score    检索相关度分数
 */
public record Source(
        int index,
        Long repoId,
        String fullName,
        String url,
        Integer stars,
        String lang,
        Double score
) {
}
