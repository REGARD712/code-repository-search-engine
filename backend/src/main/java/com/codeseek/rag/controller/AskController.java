package com.codeseek.rag.controller;

import com.codeseek.rag.model.AskRequest;
import com.codeseek.rag.model.AskResponse;
import com.codeseek.rag.service.RepoRagService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;

import java.util.Map;

/**
 * RAG 问答 HTTP 接口。
 *
 * <p>提供经典 RAG、SSE 流式与 Tool Calling 三种问答方式。</p>
 */
@RestController
@RequestMapping("/api")
public class AskController {

    private final RepoRagService repoRagService;

    /**
     * 创建问答控制器。
     *
     * @param repoRagService RAG 问答服务
     */
    public AskController(RepoRagService repoRagService) {
        this.repoRagService = repoRagService;
    }

    /**
     * 经典 RAG 问答。
     *
     * @param request 问答请求
     * @return 答案与结构化引用
     */
    @PostMapping("/ask")
    public AskResponse ask(@RequestBody AskRequest request) {
        return repoRagService.ask(request.question());
    }

    /**
     * SSE 流式问答，供前端打字机效果消费。
     *
     * @param request 问答请求
     * @return 分段输出的答案
     */
    @PostMapping(value = "/ask/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE + ";charset=UTF-8")
    public Flux<String> askStream(@RequestBody AskRequest request) {
        return repoRagService.askStream(request.question());
    }

    /**
     * Agent 版问答，模型可自主调用检索工具。
     *
     * @param request 问答请求
     * @return 答案
     */
    @PostMapping("/agent/ask")
    public Map<String, String> agentAsk(@RequestBody AskRequest request) {
        return Map.of("answer", repoRagService.agentAsk(request.question()));
    }
}
