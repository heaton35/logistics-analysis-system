/**
 * AI 智能助手 —— 专属对话页（保留完整历史会话）
 * 对话状态来自全局 AssistantProvider，与右下角悬浮球共享同一段历史。
 */
import { AssistantChat } from '../components/AssistantChat';

export function AssistantPage() {
  return <AssistantChat />;
}
