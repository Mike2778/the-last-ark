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
        "scrap": 25
      },
      "energyProduction": 2,
      "energyConsumption": 0,
      "storageCapacity": 0,
      "rate": {},
      "costGrowth": 1.32,
      "requires": {}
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
      },
      "costGrowth": 1.32,
      "requires": {}
    },
    "farm": {
      "name": "水培农场",
      "cost": {
        "scrap": 60
      },
      "energyProduction": 0,
      "energyConsumption": 1,
      "storageCapacity": 0,
      "rate": {
        "food": 0.4
      },
      "costGrowth": 1.32,
      "requires": {
        "quests": [
          "q2"
        ]
      }
    },
    "lab": {
      "name": "研究舱",
      "cost": {
        "scrap": 150,
        "food": 50
      },
      "energyProduction": 0,
      "energyConsumption": 2,
      "storageCapacity": 0,
      "rate": {
        "data": 0.2
      },
      "costGrowth": 1.35,
      "requires": {
        "quests": [
          "q_farm"
        ],
        "zones": [
          "dock"
        ]
      }
    },
    "battery": {
      "name": "储能电池组",
      "cost": {
        "scrap": 100
      },
      "energyProduction": 0,
      "energyConsumption": 0,
      "storageCapacity": 100,
      "rate": {},
      "costGrowth": 1.35,
      "requires": {
        "quests": [
          "q_farm"
        ]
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
      "rate": {},
      "costGrowth": 1,
      "requires": {
        "quests": [
          "q_ark_all"
        ],
        "ark": [
          "power",
          "navigation",
          "lifeSupport",
          "launchReady"
        ]
      },
      "maxCount": 1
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
        "scrap": 20,
        "food": 20
      },
      "requires": [],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "wasteland",
      "name": "荒原搜寻",
      "cost": {
        "food": 5
      },
      "reward": {
        "scrap": 8
      },
      "requires": [
        "dock"
      ],
      "repeatable": true,
      "maxCompletions": 9999,
      "cooldownSec": 60,
      "diminishing": 0.2,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "reactor",
      "name": "反应堆区",
      "cost": {
        "food": 500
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
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "ruins",
      "name": "城市遗迹",
      "cost": {
        "food": 1000
      },
      "reward": {
        "scrap": 500,
        "data": 80
      },
      "requires": [
        "reactor"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "comms",
      "name": "通讯塔",
      "cost": {
        "food": 2000
      },
      "reward": {
        "data": 250
      },
      "requires": [
        "ruins"
      ],
      "questRequires": [
        "q3"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "bridge",
      "name": "舰桥",
      "cost": {
        "food": 4000
      },
      "reward": {
        "data": 400
      },
      "requires": [
        "reactor"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    },
    {
      "id": "ark",
      "name": "方舟核心",
      "cost": {
        "food": 8000
      },
      "reward": {
        "data": 800
      },
      "requires": [
        "bridge"
      ],
      "questRequires": [
        "q_data"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 40
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 60
          }
        },
        {
          "id": "ev_ruins_cache",
          "type": "ruins",
          "weight": 15,
          "once": true,
          "text": "废墟深处藏着旧时代补给（一次性）",
          "reward": {
            "scrap": 300,
            "food": 200
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "设备被坠落残骸砸坏，需要维修",
          "effect": "fault"
        },
        {
          "id": "ev_survivor",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "救出一名幸存者，加入搜刮队（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "部分食物受潮变质",
          "loss": {
            "food": 50
          }
        },
        {
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 12,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 120
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ]
    }
  ],
  "quests": [
    {
      "id": "q1",
      "name": "收集 30 废料",
      "stage": 1,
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
      "id": "q_dock",
      "name": "探索残骸码头",
      "stage": 1,
      "requires": [
        "q1"
      ],
      "condition": {
        "type": "explored",
        "zone": "dock",
        "gte": 1
      },
      "reward": {
        "food": 20
      }
    },
    {
      "id": "q_food",
      "name": "储备 50 食物",
      "stage": 1,
      "requires": [
        "q_dock"
      ],
      "condition": {
        "type": "resource",
        "resource": "food",
        "gte": 50
      },
      "reward": {
        "scrap": 30
      }
    },
    {
      "id": "q2",
      "name": "建造采矿机",
      "stage": 2,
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
      "id": "q_farm",
      "name": "建造水培农场",
      "stage": 2,
      "requires": [
        "q2"
      ],
      "condition": {
        "type": "building",
        "building": "farm",
        "gte": 1
      },
      "reward": {
        "food": 50
      }
    },
    {
      "id": "q_solar",
      "name": "太阳能阵列达到 3 座",
      "stage": 2,
      "requires": [
        "q_farm"
      ],
      "condition": {
        "type": "building",
        "building": "solar",
        "gte": 3
      },
      "reward": {
        "scrap": 100
      }
    },
    {
      "id": "q_lab",
      "name": "建造研究舱",
      "stage": 3,
      "requires": [
        "q_solar"
      ],
      "condition": {
        "type": "building",
        "building": "lab",
        "gte": 1
      },
      "reward": {
        "data": 30
      }
    },
    {
      "id": "q3",
      "name": "探索反应堆区",
      "stage": 3,
      "requires": [
        "q_lab"
      ],
      "condition": {
        "type": "explored",
        "zone": "reactor",
        "gte": 1
      },
      "reward": {
        "data": 50
      }
    },
    {
      "id": "q_comms",
      "name": "恢复通讯（探索通讯塔）",
      "stage": 3,
      "requires": [
        "q3"
      ],
      "condition": {
        "type": "explored",
        "zone": "comms",
        "gte": 1
      },
      "reward": {
        "data": 100
      }
    },
    {
      "id": "q_data",
      "name": "研究数据达到 500",
      "stage": 4,
      "requires": [
        "q_comms"
      ],
      "condition": {
        "type": "resource",
        "resource": "data",
        "gte": 500
      },
      "reward": {
        "scrap": 500
      }
    },
    {
      "id": "q_bridge",
      "name": "探索舰桥",
      "stage": 4,
      "requires": [
        "q_data"
      ],
      "condition": {
        "type": "explored",
        "zone": "bridge",
        "gte": 1
      },
      "reward": {
        "data": 150
      }
    },
    {
      "id": "q_tech",
      "name": "完成 4 项科技研发",
      "stage": 4,
      "requires": [
        "q_bridge"
      ],
      "condition": {
        "type": "techCount",
        "gte": 4
      },
      "reward": {
        "scrap": 1000
      }
    },
    {
      "id": "q_ark_power",
      "name": "恢复方舟动力系统",
      "stage": 4,
      "requires": [
        "q_tech"
      ],
      "condition": {
        "type": "ark",
        "stage": "power"
      },
      "reward": {
        "data": 200
      }
    },
    {
      "id": "q_ark_all",
      "name": "完成方舟启动准备",
      "stage": 5,
      "requires": [
        "q_ark_power"
      ],
      "condition": {
        "type": "ark",
        "stage": "launchReady"
      },
      "reward": {
        "scrap": 2000
      }
    },
    {
      "id": "q4",
      "name": "建造方舟引擎（通关）",
      "stage": 5,
      "requires": [
        "q_ark_all"
      ],
      "condition": {
        "type": "building",
        "building": "engine",
        "gte": 1
      },
      "reward": {}
    }
  ],
  "techs": [
    {
      "id": "survival1",
      "name": "水培优化",
      "branch": "survival",
      "cost": {
        "data": 300
      },
      "requires": {
        "buildings": {
          "lab": 1
        }
      },
      "effect": {
        "farmRate": 1.5
      },
      "desc": "农场产量 +50%"
    },
    {
      "id": "survival2",
      "name": "口粮配给",
      "branch": "survival",
      "cost": {
        "data": 1200
      },
      "requires": {
        "techs": [
          "survival1"
        ]
      },
      "effect": {
        "foodUse": 0.5
      },
      "desc": "食物消耗 -50%"
    },
    {
      "id": "survival3",
      "name": "环境适应服",
      "branch": "survival",
      "cost": {
        "data": 3600,
        "food": 1500
      },
      "requires": {
        "techs": [
          "survival2"
        ],
        "zones": [
          "ruins"
        ]
      },
      "effect": {
        "exploreFoodDiscount": 0.5,
        "scavenge": 1.5
      },
      "desc": "探索食物消耗 -50%，搜刮 +50%"
    },
    {
      "id": "industrial1",
      "name": "采矿钻头",
      "branch": "industrial",
      "cost": {
        "data": 300
      },
      "requires": {
        "buildings": {
          "lab": 1
        }
      },
      "effect": {
        "minerRate": 1.5
      },
      "desc": "采矿产量 +50%"
    },
    {
      "id": "industrial2",
      "name": "自动化流水线",
      "branch": "industrial",
      "cost": {
        "data": 1500
      },
      "requires": {
        "techs": [
          "industrial1"
        ]
      },
      "effect": {
        "allRate": 1.25
      },
      "desc": "全部产量 +25%"
    },
    {
      "id": "industrial3",
      "name": "纳米装配",
      "branch": "industrial",
      "cost": {
        "data": 4800,
        "scrap": 3000
      },
      "requires": {
        "techs": [
          "industrial2"
        ],
        "zones": [
          "bridge"
        ]
      },
      "effect": {
        "allRate": 1.25,
        "scavenge": 2
      },
      "desc": "全部产量再 +25%，搜刮翻倍"
    },
    {
      "id": "energy1",
      "name": "光伏涂层",
      "branch": "energy",
      "cost": {
        "data": 300
      },
      "requires": {
        "buildings": {
          "lab": 1
        }
      },
      "effect": {
        "solarProduction": 1.5
      },
      "desc": "太阳能产能 +50%"
    },
    {
      "id": "energy2",
      "name": "大容量储能",
      "branch": "energy",
      "cost": {
        "data": 1200
      },
      "requires": {
        "techs": [
          "energy1"
        ]
      },
      "effect": {
        "storageBonus": 200
      },
      "desc": "储能上限 +200"
    },
    {
      "id": "energy3",
      "name": "超导电网",
      "branch": "energy",
      "cost": {
        "data": 4200
      },
      "requires": {
        "techs": [
          "energy2"
        ],
        "zones": [
          "reactor"
        ]
      },
      "effect": {
        "consumption": 0.8
      },
      "desc": "设施耗能 -20%"
    }
  ],
  "arkStages": [
    {
      "id": "power",
      "name": "恢复动力系统",
      "cost": {
        "scrap": 8400,
        "data": 3600
      },
      "requires": {
        "zones": [
          "reactor"
        ],
        "techs": [
          "energy2"
        ],
        "quests": [
          "q3"
        ]
      }
    },
    {
      "id": "navigation",
      "name": "修复导航系统",
      "cost": {
        "scrap": 16800,
        "data": 7200
      },
      "requires": {
        "ark": [
          "power"
        ],
        "zones": [
          "bridge",
          "comms"
        ],
        "techs": [
          "industrial2"
        ]
      }
    },
    {
      "id": "lifeSupport",
      "name": "修复生命维持系统",
      "cost": {
        "scrap": 25200,
        "food": 20000,
        "data": 10800
      },
      "requires": {
        "ark": [
          "navigation"
        ],
        "techs": [
          "survival2"
        ],
        "buildings": {
          "farm": 3
        }
      }
    },
    {
      "id": "launchReady",
      "name": "完成最终启动准备",
      "cost": {
        "scrap": 42000,
        "data": 18000,
        "food": 10000
      },
      "requires": {
        "ark": [
          "lifeSupport"
        ],
        "zones": [
          "ark"
        ],
        "techs": [
          "energy3"
        ],
        "quests": [
          "q_tech"
        ]
      }
    }
  ],
  "crisis": {
    "foodPerCrewPerSec": 0.02,
    "foodWarnBelow": 50,
    "stormFirstAtSec": 1200,
    "stormWarnSec": 120,
    "stormDurationSec": 180,
    "stormIntervalSec": [
      1500,
      2400
    ],
    "stormSolarFactor": 0.5,
    "faultRepairCost": {
      "scrap": 50
    }
  }
}; })(typeof self !== "undefined" ? self : this);
