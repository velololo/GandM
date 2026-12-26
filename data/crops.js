// days, yield, price of one seed, retail reference, shelf life, demand, unlock, regrowth
function crop(id, name, days, yieldCount, seed, price, life, demand, unlock = null, repeat = 0) {
  return [id, {id, name, days, yieldCount, seed, price, life, demand, unlock,
    water: 1, bonus: 0.5, repeat, stages: ['sprout', 'leaves', id]}];
}
export const crops = Object.fromEntries([
  crop('radish', 'Редис', 1, 6, 12, 14, 4, 1),
  crop('lettuce', 'Салат', 1, 4, 15, 23, 3, 0.92),
  crop('carrot', 'Морковь', 2, 8, 24, 24, 6, 0.9),
  crop('potato', 'Картофель', 3, 12, 38, 28, 8, 1.15, 'potato'),
  crop('tomato', 'Томаты', 3, 6, 64, 46, 4, 1.1, 'tomato', 2),
  crop('berry', 'Клубника', 4, 5, 86, 74, 3, 0.82, 'berry', 2),
  crop('pumpkin', 'Тыква', 5, 2, 105, 235, 10, 0.75, 'pumpkin'),
  crop('sugarBeet','Сахарная свёкла',3,16,48,4,18,.18,'sugarBeet'),
  crop('sunflower','Подсолнечник',3,18,65,1,24,.01,'sunflower'),
  crop('wheat','Пшеница',2,20,50,1,24,.12,'wheat'),
]);
crops.wheat.stages=['shoot','ears','wheat'];
crops.sugarBeet.stages=['beetShoot','beetLeaves','sugarBeet'];

crops.sunflower.stages=['sunflowerShoot','sunflowerLeaves','sunflower'];
