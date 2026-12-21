/* GENERATED from balance.json by scripts/build-balance.js — do not edit by hand. */
(function (root) { root.ArkBalance = {
  "_comment": "《最后的方舟》数值表 — 唯一数据源。改完运行 npm run build:balance 生成 balance.js（浏览器用），tests/balance.test.js 会校验两者同步。",
  "starting": {
    "resources": {
      "scrap": 0,
      "food": 10,
      "data": 0
    },
    "buildings": {
      "solar": 1
    }
  },
  "energy": {
    "baseCapacity": 100,
    "initialStored": 0
  },
  "offlineCapHours": 8,
  "scavengeAmount": 1,
  "buildings": {
    "solar": {
      "name": "太阳能阵列",
      "cost": {
        "scrap": 10
      },
      "energyProduction": 2,
      "energyConsumption": 0,
      "storageCapacity": 0,
      "rate": {}
    },
    "miner": {
      "name": "采矿机",
      "cost": {
        "scrap": 15
      },
      "energyProduction": 0,
      "energyConsumption": 1,
      "storageCapacity": 0,
      "rate": {
        "scrap": 0.5
      }
    },
    "farm": {
      "name": "水培农场",
      "cost": {
        "scrap": 20
      },
      "energyProduction": 0,
      "energyConsumption": 1,
      "storageCapacity": 0,
      "rate": {
        "food": 0.4
      }
    },
    "lab": {
      "name": "研究舱",
      "cost": {
        "scrap": 40,
        "food": 10
      },
      "energyProduction": 0,
      "energyConsumption": 2,
      "storageCapacity": 0,
      "rate": {
        "data": 0.2
      }
    },
    "engine": {
      "name": "方舟引擎",
      "cost": {
        "scrap": 200,
        "data": 50
      },
      "energyProduction": 0,
      "energyConsumption": 5,
      "storageCapacity": 0,
      "rate": {}
    }
  },
  "zones": [
    {
      "id": "dock",
      "name": "残骸码头",
      "cost": {
        "food": 0
      },
      "reward": {
        "scrap": 20
      },
      "requires": [],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": []
    },
    {
      "id": "reactor",
      "name": "反应堆区",
      "cost": {
        "food": 30
      },
      "reward": {
        "scrap": 60,
        "data": 10
      },
      "requires": [
        "dock"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": []
    },
    {
      "id": "bridge",
      "name": "舰桥",
      "cost": {
        "food": 80
      },
      "reward": {
        "data": 40
      },
      "requires": [
        "reactor"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": []
    },
    {
      "id": "ark",
      "name": "方舟核心",
      "cost": {
        "food": 150
      },
      "reward": {
        "data": 80
      },
      "requires": [
        "bridge"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": []
    }
  ],
  "quests": [
    {
      "id": "q1",
      "name": "收集 30 废料",
      "requires": [],
      "condition": {
        "type": "resource",
        "resource": "scrap",
        "gte": 30
      },
      "reward": {
        "food": 10
      }
    },
    {
      "id": "q2",
      "name": "建造采矿机",
      "requires": [
        "q1"
      ],
      "condition": {
        "type": "building",
        "building": "miner",
        "gte": 1
      },
      "reward": {
        "scrap": 20
      }
    },
    {
      "id": "q3",
      "name": "探索反应堆区",
      "requires": [
        "q2"
      ],
      "condition": {
        "type": "explored",
        "zone": "reactor",
        "gte": 1
      },
      "reward": {
        "data": 15
      }
    },
    {
      "id": "q4",
      "name": "建造方舟引擎（通关）",
      "requires": [
        "q3"
      ],
      "condition": {
        "type": "building",
        "building": "engine",
        "gte": 1
      },
      "reward": {}
    }
  ]
}; })(typeof self !== "undefined" ? self : this);
