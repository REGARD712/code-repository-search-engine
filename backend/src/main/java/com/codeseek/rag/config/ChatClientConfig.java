package com.codeseek.rag.config;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * ChatClient 配置。
 */
@Configuration
public class ChatClientConfig {

    /**
     * 基于自动配置的 ChatModel 构建 ChatClient。
     *
     * @param chatModel DashScope 聊天模型
     * @return ChatClient
     */
    @Bean
    ChatClient chatClient(ChatModel chatModel) {
        return ChatClient.builder(chatModel).build();
    }
}
