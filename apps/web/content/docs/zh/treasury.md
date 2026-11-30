# 金库与企业金库地址

面向 **X Layer 主网（`196`）** 与 **原生 USDC** 结算的企业级托管说明。

## 摘要

| 概念 | 控制台展示 | 链上含义 |
|------|------------|----------|
| **企业金库地址** | Overview 上的唯一入金地址 | 每组织托管 EOA（私钥加密存储） |
| **可用** | 可直接用于付款的余额 | `BusinessTreasury.available(organizationId)` |
| **待入账** | 已到账但未入账的 USDC | 金库 EOA 上的 USDC 余额 |
| **结算合约** | 共享基础设施（**不是**入金地址） | `BusinessTreasury` `0x951adC…Ed1` |

**客户操作：** 将 **X Layer 原生 USDC** 转入控制台展示的 **企业金库地址**。  
**不要**转入共享的 `BusinessTreasury` 合约地址——该合约为多租户，无法将裸转账归属到具体组织。

入账所需 Gas 由平台 **relayer 代付**，日常注资无需自行准备 OKB。

---

## 为何使用每组织地址

`BusinessTreasury` 为所有组织共享，账本为 `balances[organizationId]`。直接 `transfer(USDC → BusinessTreasury)` 只会增加合约代币余额，**不会**记入任何组织账本。

因此 AVENZA 为每个工作区生成唯一入金 EOA：交易所 / 钱包 → 金库地址 → API 代付 Gas → `deposit(organizationId, amount)` → **可用**余额增加。

---

## 操作流程

1. Overview → **企业金库** / **Deposit**，复制金库地址。  
2. 向该地址转入 **X Layer 原生 USDC**。  
3. 待入账出现后，点击 **入账金库**，或在付款时自动入账。  
4. **可用** 足够后即可支付客户。

失败后的结算：在同一 payment 上重试 **execute**，勿新建付款。

---

## API

前缀：`/organizations/:orgId/treasury`  
权限：`treasury:read` / `treasury:manage`

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/` | `depositAddress`、余额（可用 / 待入账） |
| `POST` | `/ensure-wallet` | 幂等开通金库地址 |
| `POST` | `/deposit` | 代付 Gas 并入账（可省略 body 表示全部待入账） |

私钥密文不会出现在任何 org / treasury 响应中。

---

## 相关文档

- [产品指南](./product-guide.md)  
- [架构](./architecture.md)  
- [智能合约](./contracts.md)  
- [安全](./security.md)  
- [主网上线](./mainnet-go-live.md)  
