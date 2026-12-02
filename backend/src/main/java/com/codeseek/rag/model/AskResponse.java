package com.codeseek.rag.model;

import java.util.List;

/**
 * RAG 问答响应。
 *
 * @param answered 是否生成了答案；拒答时为 {@code false}
 * @param answer   答案正文，拒答时为 {@code null}
 * @param sources  结构化引用列表，与正文中的 {@code [n]} 对应
 * @param reason   拒答原因，正常回答时为 {@code null}
 */
public record AskResponse(
        boolean answered,
        String answer,
        List<Source> sources,
        String reason
) {

    /**
     * 构造一个正常回答。
     *
     * @param answer  答案正文
     * @param sources 结构化引用
     * @return 问答响应
     */
    public static AskResponse ok(String answer, List<Source> sources) {
        return new AskResponse(true, answer, sources, null);
    }

    /**
     * 构造一个拒答响应。
     *
     * @param reason 拒答原因
     * @return 问答响应
     */
    public static AskResponse refuse(String reason) {
        return new AskResponse(false, null, List.of(), reason);
    }
}
