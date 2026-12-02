package com.codeseek.rag.model;

/**
 * 一条经过检索与元数据补全后的仓库命中结果。
 *
 * @param repoId   仓库数据库主键
 * @param fullName 仓库全名
 * @param url      仓库网页地址
 * @param stars    star 数，当前数据库表未存储，可能为 {@code null}
 * @param lang     主要语言，当前数据库表未存储，可能为 {@code null}
 * @param score    语义检索相关度分数
 * @param readme   仓库 README 内容，可能为空
 */
public record RepoHit(
        Long repoId,
        String fullName,
        String url,
        Integer stars,
        String lang,
        Double score,
        String readme
) {

    /**
     * 转换为接口返回的结构化引用。
     *
     * @param index 从 1 开始的引用序号
     * @return 引用来源
     */
    public Source toSource(int index) {
        return new Source(index, repoId, fullName, url, stars, lang, score);
    }
}
