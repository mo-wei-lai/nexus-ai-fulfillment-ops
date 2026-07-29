import type { Metadata } from "next";
import { OperationsConsole } from "./operations-console";

export const metadata: Metadata = {
  title: "Nexus Ops | AI 交易履约运营平台",
  description:
    "连接多智能体客服前台的订单、库存、售后、知识与 AI 治理后台。",
};

export default function Home() {
  return <OperationsConsole />;
}
