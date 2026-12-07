# Effets Forge encore refusés

105 cartes, 117 causes. Trié par nombre de cartes.

| # | Cause | Cartes | Exemples |
|---|---|---|---|
| 1 | `choix Creature.attacking+NotDefinedTargeted+powerLTX` | 3 | Kamiz, Obscura Oculus |
| 2 | `répété: qte Count$Valid Creature.RememberedPlayerCtrl+tapped` | 3 | Mjölnir, Storm Hammer |
| 3 | `effet statique Play` | 3 | Expressive Iteration, Fallen Shinobi |
| 4 | `qte PlayerCountOpponents$Amount/Minus.Remembered$Amount` | 2 | Aclazotz, Deepest Betrayal // Temple of the Dead |
| 5 | `répété: condition X` | 2 | Braids, Arisen Nightmare |
| 6 | `cout Draw.Discard<1/Card>` | 2 | Cool but Rude, Hazoret's Monument |
| 7 | `cout ChangeZone.B` | 2 | Forsaken Miner, Nether Traitor |
| 8 | `effet statique CanAttackDefender` | 2 | The Pride of Hull Clade, Walking Bulwark |
| 9 | `filtre TargetedCard.Self,Card.NotDefinedTargeted+sharesNameWith Targeted` | 2 | Echoing Return, Rat King, Verminister |
| 10 | `param ImmediateTrigger.RememberSVarAmount` | 2 | Ancient Brass Dragon |
| 11 | `dig zones` | 2 | Expressive Iteration, Karumonix, the Rat King |
| 12 | `param ChangeZone.Reorder` | 2 | Brainstorm, Brainsurge |
| 13 | `cible hors jeu Graveyard` | 2 | Angel of Finality, Bojuka Bog |
| 14 | `effet statique CantBeCast` | 2 | Conduit of Worlds, Reflector Mage |
| 15 | `param ChangeZone.UnlessSwitched` | 2 | Ripples of Undeath |
| 16 | `param Animate.Triggers` | 2 | Rivaz of the Claw, The Pride of Hull Clade |
| 17 | `animate` | 2 | Necromancy |
| 18 | `def NonTriggeredCardOwner` | 2 | Oft-Nabbed Goat |
| 19 | `différé: param Draw.Upto` | 2 | Arcane Denial |
| 20 | `r9` | 2 | Animate Dead |
| 21 | `param Dig.ExileFaceDown` | 2 | Rev, Tithe Extractor |
| 22 | `effet déclencheur Play1` | 2 | Nashi, Moon Sage's Scion |
| 23 | `effet statique Continuous` | 2 | Sundering Eruption // Volcanic Fissure |
| 24 | `param Animate.AtEOT` | 2 | Puppeteer Clique |
| 25 | `jeton c_a_gold_sac` | 2 | Curse of Opulence |
| 26 | `param Token.TokenAttacking` | 2 | Otharri, Suns' Glory |
| 27 | `cout ChangeZone.R` | 1 | Spit Flame |
| 28 | `filtre TriggeredAttacker.Creature+ControlledBy TriggeredDefendingPlayer` | 1 | Silumgar, the Drifting Death |
| 29 | `condition X` | 1 | Braids, Arisen Nightmare |
| 30 | `choix Creature.RememberedPlayerCtrl+cmcEQX,Planeswalker.RememberedPlayerCtrl+cmcEQX` | 1 | Soul Shatter |
| 31 | `param DealDamage.DamageMap` | 1 | Drakuseth, Maw of Flames |
| 32 | `param DealDamage.DividedAsYouChoose` | 1 | Fury |
| 33 | `param ChangeZone.StaticEffect` | 1 | Enduring Curiosity |
| 34 | `noeud TrigPlay` | 1 | Walk-In Closet // Forgotten Cellar |
| 35 | `param PutCounter.Support` | 1 | Generous Patron |
| 36 | `param Effect.ReplacementEffects` | 1 | Arachnogenesis |
| 37 | `param RemoveCounter.ChoiceZone` | 1 | Mari, the Killing Quill |
| 38 | `param ChangeZone.MaxTotalTargetCMC` | 1 | Ancient Brass Dragon |
| 39 | `qte TriggeredDefendingPlayer$ValidExile Card.YouOwn+counters_GE1_HIT` | 1 | Ravenloft Adventurer |
| 40 | `qte Count$Converge` | 1 | Painful Truths |
| 41 | `mode: param RemoveCounter.UpTo` | 1 | Glissa Sunslayer |
| 42 | `param Mana.PersistentMana` | 1 | Klauth, Unrivaled Ancient |
| 43 | `param PutCounter.RememberCards` | 1 | Promise of Loyalty |
| 44 | `param Effect.ForgetCounter` | 1 | Promise of Loyalty |
| 45 | `filtre Creature.!IsRemembered+ControlledBy Player.IsRemembered` | 1 | Promise of Loyalty |
| 46 | `repeat OppNonTriggeredDefender` | 1 | Shredder, Shadow Master |
| 47 | `param CopyPermanent.ImprintTokens` | 1 | Shredder, Shadow Master |
| 48 | `def ImprintedLKI` | 1 | Shredder, Shadow Master |
| 49 | `noeud TrigReturn` | 1 | Halvar, God of Battle // Sword of the Realms |
| 50 | `param ChangeZone.DifferentNames` | 1 | Tiamat |
| 51 | `cout Token.Blight<1>` | 1 | Scuzzback Scrounger |
| 52 | `param DealDamage.ExcessDamage` | 1 | Ram Through |
| 53 | `param DestroyAll.Zone` | 1 | Kindred Dominance |
| 54 | `répété: choix Creature.greatestPowerControlledByRemembered` | 1 | Crackling Doom |
| 55 | `choix Creature.greatestPowerControlledByRemembered` | 1 | Crackling Doom |
| 56 | `cout Token.Sac<1/Creature.Other/another creature you control>` | 1 | Ruthless Technomancer |
| 57 | `filtre OppNonTriggeredTarget` | 1 | Super State |
| 58 | `répété: à moins de Discard<Y/Card>` | 1 | Court of Ambition |
| 59 | `à moins de Discard<Y/Card>` | 1 | Court of Ambition |
| 60 | `choix: r13` | 1 | Deathmist Raptor |
| 61 | `condition RaidTest` | 1 | Chart a Course |
| 62 | `effet sans statique` | 1 | Approach of the Second Sun |
| 63 | `param Dig.SkipReorder` | 1 | Expressive Iteration |
| 64 | `param Clone.NewName` | 1 | Sarkhan, Soul Aflame |
| 65 | `cout Discard.Draw<1/You>` | 1 | Moon-Circuit Hacker |
| 66 | `jeton bg_1_1_pest_lifegain` | 1 | Pest Infestation |
| 67 | `r13` | 1 | Bloodghast |
| 68 | `param ChangeZone.Imprint` | 1 | Chrome Mox |
| 69 | `param Cleanup.ClearImprinted` | 1 | Chrome Mox |
| 70 | `param Pump.ForgetImprinted` | 1 | Chrome Mox |
| 71 | `mode: param Goad.TargetsWithDefinedController` | 1 | Grenzo, Havoc Raiser |
| 72 | `qte TriggerObjectsAttackers$Amount` | 1 | The Ur-Dragon |
| 73 | `jeton c_0_1_eldrazi_spawn_sac` | 1 | Pawn of Ulamog |
| 74 | `param Draw.Upto` | 1 | Arcane Denial |
| 75 | `mode: jeton c_3_2_shapeshifter_changeling` | 1 | Black Market Connections |
| 76 | `effroi 2` | 1 | They Came from the Pipes |
| 77 | `filtre Creature.ControlledBy TriggeredTarget` | 1 | Balefire Dragon |
| 78 | `noeud TrigGenericChoice` | 1 | Tergrid, God of Fright // Tergrid's Lantern |
| 79 | `qte Count$Devotion.Chosen` | 1 | Nykthos, Shrine to Nyx |
| 80 | `param Cleanup.ClearChosenColor` | 1 | Nykthos, Shrine to Nyx |
| 81 | `filtre Land.hasABasicLandType` | 1 | Boseiju, Who Endures |
| 82 | `param RevealHand.Look` | 1 | Silent-Blade Oni |
| 83 | `play` | 1 | Silent-Blade Oni |
| 84 | `param Attach.Choices` | 1 | Inventory Management |
| 85 | `param CopyPermanent.Controller` | 1 | Saw in Half |
| 86 | `param Token.AtEOT` | 1 | Lagomos, Hand of Hatred |
| 87 | `jeton u_1_1_squid_islandwalk` | 1 | Chasm Skulker |
| 88 | `noeud TrigExile` | 1 | Rona, Herald of Invasion // Rona, Tolarian Obliterator |
| 89 | `cout ChangeZone.Mill<4>` | 1 | Ashcoat of the Shadow Swarm |
| 90 | `cout Dig.Sac<1/Creature>` | 1 | Industrial Advancement |
| 91 | `noeud DBEffect` | 1 | Decadent Dragon // Expensive Taste |
| 92 | `param Dig.Tapped` | 1 | Famished Worldsire |
| 93 | `def AttackingPlayer` | 1 | Breena, the Demagogue |
| 94 | `condition PlayerCountDefinedTriggeredAttackedTarget$HasPropertylifeGTX` | 1 | Breena, the Demagogue |
| 95 | `filtre Permanent,Card.inZoneStack` | 1 | Venser, Shaper Savant |
| 96 | `répété: à moins de Sac<1/Creature>` | 1 | Acererak the Archlich |
| 97 | `à moins de Sac<1/Creature>` | 1 | Acererak the Archlich |
| 98 | `attach Valid Aura.YouCtrl,Equipment.YouCtrl` | 1 | Ardenn, Intrepid Archaeologist |
| 99 | `param DelayedTrigger.RememberNumber` | 1 | Mana Drain |
| 100 | `qte Count$TriggerRememberAmount` | 1 | Mana Drain |
| 101 | `qte PlayerCountRegisteredOpponents$HasPropertyLostLifeThisTurn` | 1 | Kaito, Bane of Nightmares |
| 102 | `param PutCounter.RememberPut` | 1 | Call the Spirit Dragons |
| 103 | `param Manifest.DefinedPlayer` | 1 | Reality Shift |
| 104 | `noeud Play` | 1 | Primordial Mist |
| 105 | `type Creature` | 1 | Patriarch's Bidding |
| 106 | `param PumpAll.RememberPumped` | 1 | Patriarch's Bidding |
| 107 | `param Token.RememberOriginalTokens` | 1 | Generous Plunderer |
| 108 | `param ImmediateTrigger.TriggerAmount` | 1 | Generous Plunderer |
| 109 | `noeud TrigToken` | 1 | Unholy Annex // Ritual Chamber |
| 110 | `param Charm.ChoiceRestriction` | 1 | Silent Hallcreeper |
| 111 | `qte PlayerCountPlayers$HighestValidGraveyard,Library,Exile Card.IsRemembered+YouOwn` | 1 | Windfall |
| 112 | `cout ChangeZone.Sac<1/Land>` | 1 | Springbloom Druid |
| 113 | `filtre Permanent.YouOwn+cmcLEX+NotDefinedTriggeredCard` | 1 | Puca's Covenant |
| 114 | `param ChangeZone.Condition` | 1 | Tear Asunder |
| 115 | `param ChangeZone.RememberLKI` | 1 | Reflector Mage |
| 116 | `jeton bg_1_1_pest_attack_lifegain` | 1 | Send in the Pest |
| 117 | `def Valid Creature.ControlledBy Player.TriggeredTarget` | 1 | Komainu Battle Armor |
