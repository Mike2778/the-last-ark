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
      "name": "坠毁区·残骸码头",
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
      ],
      "desc": "方舟坠毁的残骸散落一地，最初的补给来源。",
      "danger": 0,
      "route": "废料/食物",
      "map": {
        "x": 0,
        "y": 3,
        "icon": "🏚️",
        "terrain": "wreck"
      }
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
          "id": "ev_waste_ruins",
          "type": "ruins",
          "weight": 12,
          "once": true,
          "text": "荒原地窖藏着旧补给（一次性）",
          "reward": {
            "scrap": 250,
            "food": 150
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 10,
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
          "weight": 12,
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
          "id": "ev_data",
          "type": "tech",
          "weight": 12,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 30
          }
        }
      ],
      "desc": "可重复搜寻的荒原，收益递减，偶有幸存者。",
      "danger": 1,
      "route": "废料（可重复）",
      "map": {
        "x": 1,
        "y": 2,
        "icon": "🌾",
        "terrain": "plain"
      }
    },
    {
      "id": "desert",
      "name": "荒漠",
      "desc": "风沙漫天的荒漠，废料丰富但尘暴频发。",
      "danger": 2,
      "route": "废料（可重复·高风险）",
      "map": {
        "x": 2,
        "y": 4,
        "icon": "🌵",
        "terrain": "desert"
      },
      "cost": {
        "food": 15
      },
      "reward": {
        "scrap": 30
      },
      "requires": [
        "dock"
      ],
      "repeatable": true,
      "maxCompletions": 9999,
      "cooldownSec": 90,
      "diminishing": 0.25,
      "events": [
        {
          "id": "ev_desert_scrap",
          "type": "resource",
          "weight": 30,
          "once": false,
          "text": "沙丘下埋着运输车残骸",
          "reward": {
            "scrap": 70
          }
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 22,
          "once": false,
          "text": "荒漠尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_desert_oasis",
          "type": "ruins",
          "weight": 10,
          "once": true,
          "text": "发现地下水窖与补给（一次性）",
          "reward": {
            "food": 250
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "风沙灌入设备导致故障",
          "effect": "fault"
        },
        {
          "id": "ev_food_spoil",
          "type": "environment",
          "weight": 10,
          "once": false,
          "text": "高温让部分食物变质",
          "loss": {
            "food": 60
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 8,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 20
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
          "id": "ev_reactor_core",
          "type": "tech",
          "weight": 20,
          "once": true,
          "text": "回收反应堆控制核心数据（一次性）",
          "reward": {
            "data": 200
          }
        },
        {
          "id": "ev_rad_scrap",
          "type": "resource",
          "weight": 25,
          "once": false,
          "text": "回收耐辐射合金",
          "reward": {
            "scrap": 150
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 18,
          "once": false,
          "text": "辐射干扰导致设施故障",
          "effect": "fault"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_rad_food",
          "type": "environment",
          "weight": 12,
          "once": false,
          "text": "辐射污染了一批食物",
          "loss": {
            "food": 150
          }
        },
        {
          "id": "ev_reactor_ruins",
          "type": "ruins",
          "weight": 12,
          "once": true,
          "text": "反应堆掩体里有战前补给（一次性）",
          "reward": {
            "food": 300,
            "scrap": 200
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 60
          }
        }
      ],
      "desc": "泄漏的反应堆区，辐射会增加食物消耗。",
      "danger": 3,
      "route": "数据/废料",
      "map": {
        "x": 3,
        "y": 1,
        "icon": "☢️",
        "terrain": "rad"
      }
    },
    {
      "id": "research",
      "name": "废弃研究站",
      "desc": "旧文明研究站，数据丰富，需要研究舱支持。",
      "danger": 1,
      "route": "数据",
      "map": {
        "x": 4,
        "y": 3,
        "icon": "🔬",
        "terrain": "lab"
      },
      "cost": {
        "food": 800
      },
      "reward": {
        "data": 150,
        "scrap": 100
      },
      "requires": [
        "reactor"
      ],
      "questRequires": [
        "q_lab"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_research_data",
          "type": "tech",
          "weight": 30,
          "once": true,
          "text": "研究站主服务器数据完整回收（一次性）",
          "reward": {
            "data": 400
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 25,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 100
          }
        },
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 15,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 150
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 10,
          "once": false,
          "text": "实验室设备短路波及基地",
          "effect": "fault"
        },
        {
          "id": "ev_research_ruins",
          "type": "ruins",
          "weight": 12,
          "once": true,
          "text": "冷库里有保存完好的补给（一次性）",
          "reward": {
            "food": 400
          }
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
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
          "id": "ev_ruins_cache2",
          "type": "ruins",
          "weight": 18,
          "once": true,
          "text": "商场金库里有旧时代补给（一次性）",
          "reward": {
            "scrap": 600,
            "food": 300
          }
        },
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 25,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 120
          }
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 15,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 150
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "塌方砸坏了设备",
          "effect": "fault"
        },
        {
          "id": "ev_survivor2",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "废墟里救出第二名幸存者（一次性）",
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
          "id": "ev_tech_data",
          "type": "tech",
          "weight": 14,
          "once": true,
          "text": "回收到稀有科技数据（一次性）",
          "reward": {
            "data": 250
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 14,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 80
          }
        }
      ],
      "desc": "旧文明城市废墟，藏着补给与真相。",
      "danger": 2,
      "route": "废料/数据",
      "map": {
        "x": 5,
        "y": 2,
        "icon": "🏙️",
        "terrain": "ruin"
      }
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
          "id": "ev_comms_data",
          "type": "tech",
          "weight": 25,
          "once": true,
          "text": "恢复通讯协议数据（一次性）",
          "reward": {
            "data": 300
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 25,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 100
          }
        },
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 15,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 100
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 10,
          "once": false,
          "text": "天线阵列故障波及基地设备",
          "effect": "fault"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 12,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 10,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 100
          }
        }
      ],
      "desc": "恢复通讯的关键设施，林晚的信号来自这里。",
      "danger": 1,
      "route": "数据",
      "map": {
        "x": 6,
        "y": 0,
        "icon": "📡",
        "terrain": "hill"
      }
    },
    {
      "id": "underground",
      "name": "地下遗迹",
      "desc": "城市之下的古代遗迹，星球秘密的源头。",
      "danger": 3,
      "route": "数据/废料（高风险）",
      "map": {
        "x": 5,
        "y": 4,
        "icon": "🕳️",
        "terrain": "cave"
      },
      "cost": {
        "food": 3000
      },
      "reward": {
        "data": 300,
        "scrap": 800
      },
      "requires": [
        "ruins"
      ],
      "questRequires": [
        "q_bridge"
      ],
      "repeatable": false,
      "maxCompletions": 1,
      "cooldownSec": 0,
      "events": [
        {
          "id": "ev_under_truth",
          "type": "tech",
          "weight": 30,
          "once": true,
          "text": "遗迹壁画揭示方舟的真正使命（一次性）",
          "reward": {
            "data": 600
          }
        },
        {
          "id": "ev_under_cache",
          "type": "ruins",
          "weight": 20,
          "once": true,
          "text": "遗迹宝库藏着大量补给（一次性）",
          "reward": {
            "scrap": 1000,
            "food": 500
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 15,
          "once": false,
          "text": "遗迹机关损坏了设备",
          "effect": "fault"
        },
        {
          "id": "ev_survivor3",
          "type": "survivor",
          "weight": 8,
          "once": true,
          "text": "遗迹深处救出守墓人后裔（一次性）",
          "effect": "crew"
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 15,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 150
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
          "id": "ev_bridge_data",
          "type": "tech",
          "weight": 25,
          "once": true,
          "text": "舰桥导航数据库完整回收（一次性）",
          "reward": {
            "data": 500
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 20,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 150
          }
        },
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 300
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 12,
          "once": false,
          "text": "舰桥设备短路波及基地",
          "effect": "fault"
        },
        {
          "id": "ev_bridge_ruins",
          "type": "ruins",
          "weight": 12,
          "once": true,
          "text": "船长储物柜里有补给（一次性）",
          "reward": {
            "food": 400,
            "scrap": 300
          }
        },
        {
          "id": "ev_storm",
          "type": "environment",
          "weight": 8,
          "once": false,
          "text": "尘暴逼近，太阳能出力下降",
          "effect": "storm"
        }
      ],
      "desc": "方舟舰桥，导航数据与船长日志在此。",
      "danger": 2,
      "route": "数据",
      "map": {
        "x": 7,
        "y": 1,
        "icon": "🛸",
        "terrain": "wreck"
      }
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
          "id": "ev_ark_data",
          "type": "tech",
          "weight": 30,
          "once": true,
          "text": "方舟核心AI交出启动密钥数据（一次性）",
          "reward": {
            "data": 800
          }
        },
        {
          "id": "ev_data",
          "type": "tech",
          "weight": 20,
          "once": false,
          "text": "下载到一段研究数据",
          "reward": {
            "data": 200
          }
        },
        {
          "id": "ev_scrap_cache",
          "type": "resource",
          "weight": 20,
          "once": false,
          "text": "发现废料堆",
          "reward": {
            "scrap": 400
          }
        },
        {
          "id": "ev_damage",
          "type": "damage",
          "weight": 10,
          "once": false,
          "text": "核心舱能量波动导致设施故障",
          "effect": "fault"
        },
        {
          "id": "ev_food_cache",
          "type": "resource",
          "weight": 12,
          "once": false,
          "text": "找到密封食物箱",
          "reward": {
            "food": 300
          }
        }
      ],
      "desc": "方舟核心舱，启动引擎前的最后一站。",
      "danger": 3,
      "route": "数据",
      "map": {
        "x": 7,
        "y": 3,
        "icon": "🚀",
        "terrain": "ark"
      }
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
      "id": "q_scavenge",
      "name": "手动搜刮 40 次（或采矿机达到 3 台）",
      "stage": 1,
      "requires": [
        "q1"
      ],
      "condition": {
        "type": "any",
        "conditions": [
          {
            "type": "clicks",
            "gte": 40
          },
          {
            "type": "building",
            "building": "miner",
            "gte": 3
          }
        ]
      },
      "reward": {
        "food": 15
      }
    },
    {
      "id": "q_dock",
      "name": "探索坠毁区·残骸码头",
      "stage": 1,
      "requires": [
        "q_scavenge"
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
      "name": "储备 60 食物（支线）",
      "stage": 1,
      "requires": [
        "q_dock"
      ],
      "condition": {
        "type": "resource",
        "resource": "food",
        "gte": 60
      },
      "reward": {
        "scrap": 30
      },
      "optional": true
    },
    {
      "id": "q2",
      "name": "建造采矿机",
      "stage": 2,
      "requires": [
        "q_dock"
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
      "id": "q_miners",
      "name": "采矿机达到 3 台",
      "stage": 2,
      "requires": [
        "q2"
      ],
      "condition": {
        "type": "building",
        "building": "miner",
        "gte": 3
      },
      "reward": {
        "scrap": 60
      }
    },
    {
      "id": "q_farm",
      "name": "建造水培农场",
      "stage": 2,
      "requires": [
        "q_miners"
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
      "id": "q_wasteland",
      "name": "探索荒原 3 次",
      "stage": 2,
      "requires": [
        "q_farm"
      ],
      "condition": {
        "type": "explored",
        "zone": "wasteland",
        "gte": 3
      },
      "reward": {
        "food": 60,
        "scrap": 60
      }
    },
    {
      "id": "q_desert",
      "name": "探索荒漠 2 次（支线）",
      "stage": 2,
      "requires": [
        "q_dock"
      ],
      "condition": {
        "type": "explored",
        "zone": "desert",
        "gte": 2
      },
      "reward": {
        "scrap": 80
      },
      "optional": true
    },
    {
      "id": "q_solar",
      "name": "太阳能阵列达到 3 座",
      "stage": 2,
      "requires": [
        "q_wasteland"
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
      "id": "q_battery",
      "name": "建造储能电池组",
      "stage": 2,
      "requires": [
        "q_solar"
      ],
      "condition": {
        "type": "building",
        "building": "battery",
        "gte": 1
      },
      "reward": {
        "data": 20
      }
    },
    {
      "id": "q_lab",
      "name": "建造研究舱",
      "stage": 3,
      "requires": [
        "q_battery"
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
      "id": "q_research",
      "name": "探索废弃研究站",
      "stage": 3,
      "requires": [
        "q3"
      ],
      "condition": {
        "type": "explored",
        "zone": "research",
        "gte": 1
      },
      "reward": {
        "data": 80
      }
    },
    {
      "id": "q_comms",
      "name": "恢复通讯（探索通讯塔）",
      "stage": 3,
      "requires": [
        "q_research"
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
      "id": "q_crew",
      "name": "船员达到 2 人（支线）",
      "stage": 3,
      "requires": [
        "q_comms"
      ],
      "condition": {
        "type": "crew",
        "gte": 2
      },
      "reward": {
        "food": 200
      },
      "optional": true
    },
    {
      "id": "q_story",
      "name": "做出 3 次故事抉择（支线）",
      "stage": 3,
      "requires": [
        "q_lab"
      ],
      "condition": {
        "type": "storyCount",
        "gte": 3
      },
      "reward": {
        "data": 100
      },
      "optional": true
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
      "id": "q_underground",
      "name": "探索地下遗迹",
      "stage": 4,
      "requires": [
        "q_bridge"
      ],
      "condition": {
        "type": "explored",
        "zone": "underground",
        "gte": 1
      },
      "reward": {
        "data": 200,
        "scrap": 500
      }
    },
    {
      "id": "q_tech",
      "name": "完成 4 项科技研发",
      "stage": 4,
      "requires": [
        "q_underground"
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
      "id": "q_tech_master",
      "name": "完成 9 项科技研发（支线）",
      "stage": 5,
      "requires": [
        "q_tech"
      ],
      "condition": {
        "type": "techCount",
        "gte": 9
      },
      "reward": {
        "scrap": 3000
      },
      "optional": true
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
    },
    {
      "id": "survival4",
      "name": "医疗与生态舱",
      "branch": "survival",
      "cost": {
        "data": 3200,
        "food": 1000
      },
      "requires": {
        "techs": [
          "survival3"
        ]
      },
      "effect": {
        "farmRate": 1.3,
        "foodUse": 0.75
      },
      "desc": "农场产量 +30%，食物消耗 -25%"
    },
    {
      "id": "industrial4",
      "name": "智能产线",
      "branch": "industrial",
      "cost": {
        "data": 3600,
        "scrap": 2500
      },
      "requires": {
        "techs": [
          "industrial3"
        ]
      },
      "effect": {
        "allRate": 1.2,
        "consumption": 1.12
      },
      "desc": "全部产量 +20%，但耗能 +12%"
    },
    {
      "id": "energy4",
      "name": "量子储能",
      "branch": "energy",
      "cost": {
        "data": 3400
      },
      "requires": {
        "techs": [
          "energy3"
        ]
      },
      "effect": {
        "solarProduction": 1.3,
        "storageBonus": 300
      },
      "desc": "太阳能产能 +30%，储能上限 +300"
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
    },
    "flareFirstAtSec": 2400,
    "flareWarnSec": 180,
    "flareDurationSec": 120,
    "flareIntervalSec": [
      2400,
      3600
    ],
    "flareSolarFactor": 0.25,
    "radiationFoodFactor": 1.5,
    "emergencyHarvest": {
      "energyCost": 50,
      "foodGain": 120,
      "cooldownSec": 300
    },
    "loadShed": {
      "consumptionFactor": 0.7,
      "rateFactor": 0.85
    }
  },
  "story": [
    {
      "id": "st_crash",
      "title": "坠毁之后",
      "speaker": "守望者（方舟AI）",
      "trigger": {
        "quest": "q1"
      },
      "text": "方舟坠毁，船员四散。守望者问你：先救人，还是先抢修设备？",
      "choices": [
        {
          "id": "medic",
          "label": "优先救人（食物 -10，食物消耗 -10%）",
          "effect": {
            "resources": {
              "food": -10
            },
            "flag": "medic"
          }
        },
        {
          "id": "engineer",
          "label": "优先抢修（废料 +30，采矿 +10%、耗能 +5%）",
          "effect": {
            "resources": {
              "scrap": 30
            },
            "flag": "engineer"
          }
        }
      ]
    },
    {
      "id": "st_signal",
      "title": "微弱的求救信号",
      "speaker": "林晚（通讯员）",
      "trigger": {
        "zone": "dock"
      },
      "text": "残骸深处传来林晚的求救信号。回应她需要分出食物，但她能加入搜刮队。",
      "choices": [
        {
          "id": "ally",
          "label": "回应求救（食物 -40，船员 +1，搜刮 +15%）",
          "effect": {
            "resources": {
              "food": -40
            },
            "crew": 1,
            "flag": "ally"
          }
        },
        {
          "id": "cautious",
          "label": "先侦察（数据 +40，探索食物消耗 -10%）",
          "effect": {
            "resources": {
              "data": 40
            },
            "flag": "cautious"
          }
        }
      ]
    },
    {
      "id": "st_water",
      "title": "水培农场的抉择",
      "speaker": "老陈（工程师）",
      "trigger": {
        "quest": "q_farm"
      },
      "text": "老陈说水培系统可以扩建，也可以改成定量配给省食物。",
      "choices": [
        {
          "id": "expand",
          "label": "扩建水培（废料 -100，农场产量 +15%）",
          "effect": {
            "resources": {
              "scrap": -100
            },
            "flag": "expand"
          }
        },
        {
          "id": "ration",
          "label": "定量配给（食物消耗 -15%）",
          "effect": {
            "flag": "ration"
          }
        }
      ]
    },
    {
      "id": "st_reactor_log",
      "title": "反应堆日志",
      "speaker": "旧日志",
      "trigger": {
        "zone": "reactor"
      },
      "text": "日志显示辐射正在扩散。封存辐射区要花废料，利用同位素则能增产但伤身。",
      "choices": [
        {
          "id": "shielded",
          "label": "封存辐射区（废料 -200，解除辐射，耗能 +5%）",
          "effect": {
            "resources": {
              "scrap": -200
            },
            "flag": "shielded"
          }
        },
        {
          "id": "isotope",
          "label": "冒险利用同位素（数据 +100，太阳能 +15%、食物消耗 +10%）",
          "effect": {
            "resources": {
              "data": 100
            },
            "flag": "isotope"
          }
        }
      ]
    },
    {
      "id": "st_comms",
      "title": "通讯恢复",
      "speaker": "林晚（通讯员）",
      "trigger": {
        "quest": "q_comms"
      },
      "text": "通讯塔恢复。广播坐标可能引来幸存者，加密通讯则更安全。",
      "choices": [
        {
          "id": "beacon",
          "label": "广播坐标（食物 -300，船员 +1）",
          "effect": {
            "resources": {
              "food": -300
            },
            "crew": 1,
            "flag": "beacon"
          }
        },
        {
          "id": "cipher",
          "label": "加密通讯（数据 +300，研究速度 +10%）",
          "effect": {
            "resources": {
              "data": 300
            },
            "flag": "cipher"
          }
        }
      ]
    },
    {
      "id": "st_ruins_truth",
      "title": "遗迹真相",
      "speaker": "旧日志",
      "trigger": {
        "zone": "ruins"
      },
      "text": "城市遗迹的记录表明：这颗星球曾是方舟的补给站，上一批人没有离开。公开真相会提振士气，也会增加消耗。",
      "choices": [
        {
          "id": "truth",
          "label": "公开真相（搜刮 +20%，食物消耗 +5%）",
          "effect": {
            "flag": "truth"
          }
        },
        {
          "id": "secret",
          "label": "隐瞒真相（废料 +500）",
          "effect": {
            "resources": {
              "scrap": 500
            },
            "flag": "secret"
          }
        }
      ]
    },
    {
      "id": "st_ark_choice",
      "title": "带走什么",
      "speaker": "守望者（方舟AI）",
      "trigger": {
        "ark": "power"
      },
      "text": "方舟动力恢复。货舱有限：种子库保未来，数据库保文明。",
      "choices": [
        {
          "id": "seeds",
          "label": "带走种子库（食物 -500，农场产量 +20%）",
          "effect": {
            "resources": {
              "food": -500
            },
            "flag": "seeds"
          }
        },
        {
          "id": "archive",
          "label": "带走数据库（废料 -500，研究速度 +20%）",
          "effect": {
            "resources": {
              "scrap": -500
            },
            "flag": "archive"
          }
        }
      ]
    },
    {
      "id": "st_launch",
      "title": "启航前夜",
      "speaker": "林晚（通讯员）",
      "trigger": {
        "ark": "launchReady"
      },
      "text": "启动准备完成。林晚问：要不要为后来者留下信标？",
      "choices": [
        {
          "id": "together",
          "label": "全员登船（食物 +200）",
          "effect": {
            "resources": {
              "food": 200
            },
            "flag": "together"
          }
        },
        {
          "id": "leave_beacon",
          "label": "留下信标（废料 -300，搜刮 +10%）",
          "effect": {
            "resources": {
              "scrap": -300
            },
            "flag": "leave_beacon"
          }
        }
      ]
    }
  ],
  "storyModifiers": {
    "medic": {
      "foodUse": 0.9
    },
    "engineer": {
      "minerRate": 1.1,
      "consumption": 1.05
    },
    "ally": {
      "scavenge": 1.15
    },
    "cautious": {
      "exploreFoodDiscount": 0.9
    },
    "expand": {
      "farmRate": 1.15
    },
    "ration": {
      "foodUse": 0.85
    },
    "shielded": {
      "consumption": 1.05
    },
    "isotope": {
      "solarProduction": 1.15,
      "foodUse": 1.1
    },
    "cipher": {
      "dataRate": 1.1
    },
    "truth": {
      "scavenge": 1.2,
      "foodUse": 1.05
    },
    "seeds": {
      "farmRate": 1.2
    },
    "archive": {
      "dataRate": 1.2
    },
    "leave_beacon": {
      "scavenge": 1.1
    }
  },
  "logs": [
    {
      "id": "log_dock",
      "zone": "dock",
      "title": "坠毁记录",
      "text": "方舟在进入大气层时解体，核心舱迫降于此。"
    },
    {
      "id": "log_wasteland",
      "zone": "wasteland",
      "title": "荒原手记",
      "text": "荒原曾是农田，土壤里还有旧时代的种子。"
    },
    {
      "id": "log_desert",
      "zone": "desert",
      "title": "运输车残骸",
      "text": "运输车队在尘暴中迷失，货物散落荒漠。"
    },
    {
      "id": "log_reactor",
      "zone": "reactor",
      "title": "反应堆警告",
      "text": "辐射泄漏未止，封存或适应，二选一。"
    },
    {
      "id": "log_research",
      "zone": "research",
      "title": "研究站日志",
      "text": "研究员们在研究如何让方舟再次升空。"
    },
    {
      "id": "log_ruins",
      "zone": "ruins",
      "title": "城市档案",
      "text": "这座城市是方舟补给站，居民最终没有登船。"
    },
    {
      "id": "log_comms",
      "zone": "comms",
      "title": "通讯记录",
      "text": "林晚的信号循环播放了很久，直到你回应。"
    },
    {
      "id": "log_underground",
      "zone": "underground",
      "title": "遗迹壁画",
      "text": "壁画记载：方舟的使命是把种子带向新世界。"
    },
    {
      "id": "log_bridge",
      "zone": "bridge",
      "title": "船长日志",
      "text": "船长把最后的燃料留给了核心舱。"
    },
    {
      "id": "log_ark",
      "zone": "ark",
      "title": "守望者的话",
      "text": "“带上他们，回家。”"
    }
  ]
}; })(typeof self !== "undefined" ? self : this);
