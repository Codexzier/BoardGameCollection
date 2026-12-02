#include <iostream>
#include <vector>

void tabelleAusgeben(const std::vector<std::vector<int>>& tabelle) {
    const int zeilen = static_cast<int>(tabelle.size());
    int z = 0;
    while (z < zeilen) {
        const int spalten = static_cast<int>(tabelle[z].size());
        int s = 0;
        while (s < spalten) {
            std::cout << '[' << z << "][" << s << "] = " << tabelle[z][s] << std::endl;
            s++;
        }
        z++;
    }
}
