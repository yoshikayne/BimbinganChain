import type { Abi } from "viem";
import abi from "../../../abi/BimbinganChain.json";
import deployment from "../../../deployments/sepolia.json";
import { address } from "./read-api";

// Canonical repo exports; do not maintain another manually copied ABI/address.
export const bimbinganAbi = abi as Abi;
export const bimbinganDeployment = { chainId: deployment.chainId, address: address(deployment.address) };
