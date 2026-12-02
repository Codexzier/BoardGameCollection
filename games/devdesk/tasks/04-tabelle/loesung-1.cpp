#include <iostream>
#include <vector>

void tabelleAusgeben(const std::vector<std::vector<int>>& tabelle) {
    for (std::size_t zeile = 0; zeile < tabelle.size(); ++zeile) {
        for (std::size_t spalte = 0; spalte < tabelle[zeile].size(); ++spalte) {
            std::cout << "[" << zeile << "][" << spalte << "] = " << tabelle[zeile][spalte] << "\n";
        }
    }
}
